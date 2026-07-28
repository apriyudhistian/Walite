const express = require('express');
const http = require('http');
const { Server } = require('socket.io');
const { Client, LocalAuth } = require('whatsapp-web.js');
const QRCode = require('qrcode');

const app = express();
const server = http.createServer(app);
const io = new Server(server);

app.use(express.static('public'));

// Konfigurasi WhatsApp Client
const client = new Client({
    authStrategy: new LocalAuth(),
    puppeteer: {
        headless: true,
        args: [
            '--no-sandbox',
            '--disable-setuid-sandbox',
            '--disable-dev-shm-usage',
            '--disable-accelerated-2d-canvas',
            '--no-first-run',
            '--no-zygote',
            '--disable-gpu'
        ]
    }
});

let isReady = false;

// Event ketika QR Code dihasilkan
client.on('qr', (qr) => {
    QRCode.toDataURL(qr, (err, url) => {
        if (!err) {
            io.emit('qr', url);
        }
    });
});

// Event ketika WhatsApp berhasil login
client.on('ready', async () => {
    isReady = true;
    console.log('WhatsApp Web Siap!');
    io.emit('ready');
    loadChats();
});

// Event ketika pesan masuk
client.on('message', async (msg) => {
    io.emit('message_received', {
        from: msg.from,
        body: msg.body,
        timestamp: msg.timestamp
    });
});

// Komunikasi WebSocket
io.on('connection', (socket) => {
    if (isReady) {
        socket.emit('ready');
        loadChats();
    }

    // Mengambil daftar percakapan
    socket.on('get_chats', () => {
        loadChats();
    });

    // Mengambil pesan dari chat tertentu
    socket.on('get_messages', async (chatId) => {
        try {
            const chat = await client.getChatById(chatId);
            const messages = await chat.fetchMessages({ limit: 50 });
            socket.emit('messages_loaded', { chatId, messages });
        } catch (err) {
            console.error(err);
        }
    });

    // Kirim Pesan
    socket.on('send_message', async ({ to, message }) => {
        try {
            await client.sendMessage(to, message);
            socket.emit('message_sent', { to, message });
        } catch (err) {
            console.error('Gagal mengirim pesan:', err);
        }
    });
});

async function loadChats() {
    try {
        const chats = await client.getChats();
        const formattedChats = chats.map(c => ({
            id: c.id._serialized,
            name: c.name || c.id.user,
            unreadCount: c.unreadCount
        }));
        io.emit('chats_loaded', formattedChats);
    } catch (err) {
        console.error('Error loading chats:', err);
    }
}

client.initialize();

const PORT = process.env.PORT || 3000;
server.listen(PORT, () => {
    console.log(`Server berjalan di port ${PORT}`);
});
