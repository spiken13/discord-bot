// Discord Bot för FiveM Server Management
// Kör denna som en separat Node.js applikation

const { Client, GatewayIntentBits, EmbedBuilder, AttachmentBuilder } = require('discord.js');
const fs = require('fs');
const path = require('path');
const { exec } = require('child_process');
const axios = require('axios');

// KONFIGURATION
const CONFIG = {
    // Discord bot token
    BOT_TOKEN: '',
    
    // Ditt Discord ID (endast du kan använda kommandona)
    OWNER_ID: '455413009137795072',
    
    // FiveM server detaljer
    FIVEM_SERVER: {
        // Sökväg till server mappen
        PATH: 'C:\Users\Administrator\Desktop\Server\txData\FiveMBasicServerCFXDefault_A8E9B9.base\resources', // ÄNDRA DENNA!
        
        // Server restart kommando
        RESTART_CMD: 'sudo systemctl restart fivem', // ÄNDRA DENNA!
        
        // FiveM server IP och port för API calls
        IP: '193.181.23.20',
        PORT: '30120'
    },
    
    // Command prefix
    PREFIX: '!',
    
    // Channel ID där kommandon fungerar (optional - lämna tom för alla kanaler)
    COMMAND_CHANNEL: '' // '1234567890123456789'
};

// Bot setup
const client = new Client({ 
    intents: [
        GatewayIntentBits.Guilds, 
        GatewayIntentBits.GuildMessages, 
        GatewayIntentBits.MessageContent,
        GatewayIntentBits.DirectMessages
    ] 
});

// Banlist hantering
const BANLIST_FILE = path.join(__dirname, 'banlist.json');
let banList = {};

function loadBanList() {
    try {
        if (fs.existsSync(BANLIST_FILE)) {
            banList = JSON.parse(fs.readFileSync(BANLIST_FILE, 'utf8'));
            console.log(`📋 Laddade ${Object.keys(banList).length} ban från banlist`);
        }
    } catch (error) {
        console.error('❌ Fel vid laddning av banlist:', error);
    }
}

function saveBanList() {
    try {
        fs.writeFileSync(BANLIST_FILE, JSON.stringify(banList, null, 2));
        return true;
    } catch (error) {
        console.error('❌ Fel vid sparande av banlist:', error);
        return false;
    }
}

// FiveM API funktioner
async function getFiveMPlayers() {
    try {
        const response = await axios.get(`http://${CONFIG.FIVEM_SERVER.IP}:${CONFIG.FIVEM_SERVER.PORT}/players.json`, {
            timeout: 5000
        });
        return response.data;
    } catch (error) {
        console.error('❌ Fel vid hämtning av spelare:', error);
        return null;
    }
}

async function getFiveMInfo() {
    try {
        const response = await axios.get(`http://${CONFIG.FIVEM_SERVER.IP}:${CONFIG.FIVEM_SERVER.PORT}/info.json`, {
            timeout: 5000
        });
        return response.data;
    } catch (error) {
        console.error('❌ Fel vid hämtning av serverinfo:', error);
        return null;
    }
}

// Utility funktioner
function createEmbed(title, description, color = 0x3498db) {
    return new EmbedBuilder()
        .setTitle(title)
        .setDescription(description)
        .setColor(color)
        .setTimestamp()
        .setFooter({ text: 'FiveM Server Management Bot' });
}

function hasPermission(userId) {
    return userId === CONFIG.OWNER_ID;
}

function findFiles(searchTerm, maxResults = 10) {
    return new Promise((resolve) => {
        const isWindows = process.platform === 'win32';
        let command;
        
        if (isWindows) {
            command = `dir "${CONFIG.FIVEM_SERVER.PATH}" /s /b | findstr /i "${searchTerm}"`;
        } else {
            command = `find "${CONFIG.FIVEM_SERVER.PATH}" -type f -name "*${searchTerm}*" 2>/dev/null | head -${maxResults}`;
        }
        
        exec(command, (error, stdout) => {
            if (error) {
                resolve([]);
                return;
            }
            
            const results = stdout.trim().split('\n').filter(line => line.length > 0);
            resolve(results.slice(0, maxResults));
        });
    });
}

// Bot event handlers
client.once('ready', () => {
    console.log('🤖 Discord bot är online!');
    console.log(`📋 Inloggad som: ${client.user.tag}`);
    console.log(`🔧 Kommando prefix: ${CONFIG.PREFIX}`);
    console.log(`👑 Owner ID: ${CONFIG.OWNER_ID}`);
    
    loadBanList();
    
    // Sätt bot status
    client.user.setActivity('FiveM Server Management', { type: 'WATCHING' });
});

client.on('messageCreate', async (message) => {
    // Ignorera bot meddelanden
    if (message.author.bot) return;
    
    // Kontrollera prefix
    if (!message.content.startsWith(CONFIG.PREFIX)) return;
    
    // Kontrollera behörighet
    if (!hasPermission(message.author.id)) {
        return message.reply('❌ Du har inte behörighet att använda denna bot!');
    }
    
    // Kontrollera kanal (om specificerad)
    if (CONFIG.COMMAND_CHANNEL && message.channel.id !== CONFIG.COMMAND_CHANNEL) {
        return;
    }
    
    // Parse kommando
    const args = message.content.slice(CONFIG.PREFIX.length).trim().split(/ +/);
    const command = args.shift().toLowerCase();
    
    console.log(`📝 Kommando: ${command} från ${message.author.tag}`);
    
    // Kommando hantering
    switch (command) {
        case 'restart':
            await handleRestart(message);
            break;
            
        case 'players':
        case 'list':
            await handlePlayers(message);
            break;
            
        case 'info':
            await handleServerInfo(message);
            break;
            
        case 'fil':
        case 'file':
            await handleFile(message, args);
            break;
            
        case 'search':
        case 'sök':
            await handleSearch(message, args);
            break;
            
        case 'ban':
            await handleBan(message, args);
            break;
            
        case 'unban':
            await handleUnban(message, args);
            break;
            
        case 'banlist':
            await handleBanlist(message);
            break;
            
        case 'help':
        case 'hjälp':
            await handleHelp(message);
            break;
            
        default:
            message.reply('❓ Okänt kommando! Använd `!help` för hjälp.');
    }
});

// Kommando funktioner
async function handleRestart(message) {
    const embed = createEmbed('🔄 Server Restart', 'Startar om servern...', 0xff9900);
    const msg = await message.reply({ embeds: [embed] });
    
    exec(CONFIG.FIVEM_SERVER.RESTART_CMD, (error, stdout, stderr) => {
        const newEmbed = error 
            ? createEmbed('❌ Restart Fel', `Fel vid restart:\n\`\`\`${error.message}\`\`\``, 0xff0000)
            : createEmbed('✅ Server Restarted', 'Servern har startats om!', 0x00ff00);
            
        msg.edit({ embeds: [newEmbed] });
    });
    
    console.log(`🔄 Server restart initierad av ${message.author.tag}`);
}

async function handlePlayers(message) {
    const players = await getFiveMPlayers();
    
    if (!players) {
        return message.reply({ embeds: [createEmbed('❌ Fel', 'Kunde inte hämta spelare från servern', 0xff0000)] });
    }
    
    let description = `**👥 Online Spelare (${players.length}):**\n\n`;
    
    if (players.length === 0) {
        description += '*Inga spelare online*';
    } else {
        players.forEach(player => {
            description += `**${player.id}** - ${player.name} (Ping: ${player.ping}ms)\n`;
        });
    }
    
    const embed = createEmbed('🎮 Spellista', description, 0x3498db);
    message.reply({ embeds: [embed] });
}

async function handleServerInfo(message) {
    const info = await getFiveMInfo();
    const players = await getFiveMPlayers();
    
    if (!info) {
        return message.reply({ embeds: [createEmbed('❌ Fel', 'Kunde inte hämta serverinfo', 0xff0000)] });
    }
    
    const description = `**Server:** ${info.vars?.sv_hostname || 'Okänd'}\n` +
                       `**Spelare:** ${players ? players.length : '?'}/${info.vars?.sv_maxclients || '?'}\n` +
                       `**Map:** ${info.mapname || 'Okänd'}\n` +
                       `**Resources:** ${info.resources?.length || 0}`;
    
    const embed = createEmbed('ℹ️ Server Information', description, 0x3498db);
    message.reply({ embeds: [embed] });
}

async function handleFile(message, args) {
    if (args.length < 1) {
        return message.reply('❌ Användning: `!fil <filnamn>`');
    }
    
    const fileName = args.join(' ');
    const statusMsg = await message.reply(`🔍 Söker efter fil: **${fileName}**...`);
    
    try {
        const results = await findFiles(fileName, 5);
        
        if (results.length === 0) {
            return statusMsg.edit(`❌ Ingen fil hittad med namnet: **${fileName}**`);
        }
        
        // Hitta exakt match eller ta första resultatet
        let filePath = results.find(result => {
            const name = path.basename(result);
            return name.toLowerCase() === fileName.toLowerCase();
        }) || results[0];
        
        // Kontrollera filstorlek
        const stats = fs.statSync(filePath);
        if (stats.size > 8 * 1024 * 1024) { // 8MB limit
            return statusMsg.edit(`❌ Filen är för stor (${Math.round(stats.size / 1024 / 1024)}MB). Discord limit: 8MB`);
        }
        
        const attachment = new AttachmentBuilder(filePath);
        const embed = createEmbed('📎 Fil Skickad', `**Fil:** ${path.basename(filePath)}\n**Storlek:** ${Math.round(stats.size / 1024)}KB`, 0x00ff00);
        
        await message.author.send({ embeds: [embed], files: [attachment] });
        statusMsg.edit(`✅ Fil **${path.basename(filePath)}** skickad till dina DMs!`);
        
    } catch (error) {
        console.error('Fil error:', error);
        statusMsg.edit(`❌ Fel vid skickande av fil: ${error.message}`);
    }
}

async function handleSearch(message, args) {
    if (args.length < 1) {
        return message.reply('❌ Användning: `!search <sökterm>`');
    }
    
    const searchTerm = args.join(' ');
    const statusMsg = await message.reply(`🔍 Söker efter: **${searchTerm}**...`);
    
    const results = await findFiles(searchTerm, 15);
    
    if (results.length === 0) {
        return statusMsg.edit(`❌ Inga filer hittade för: **${searchTerm}**`);
    }
    
    let description = `🔍 **Sökresultat för "${searchTerm}" (${results.length} träffar):**\n\n`;
    
    results.forEach((result, index) => {
        const fileName = path.basename(result);
        const relativePath = result.replace(CONFIG.FIVEM_SERVER.PATH, '').replace(/\\/g, '/');
        description += `**${index + 1}.** ${fileName}\n📍 \`${relativePath}\`\n\n`;
    });
    
    if (description.length > 4000) {
        description = description.substring(0, 3900) + '\n*... och fler träffar*';
    }
    
    const embed = createEmbed('🔍 Sökresultat', description, 0x3498db);
    statusMsg.edit({ content: '', embeds: [embed] });
}

async function handleBan(message, args) {
    if (args.length < 2) {
        return message.reply('❌ Användning: `!ban <spelare_id/namn> <anledning>`');
    }
    
    const playerIdentifier = args[0];
    const reason = args.slice(1).join(' ');
    
    const banInfo = {
        identifier: playerIdentifier,
        reason: reason,
        admin: message.author.tag,
        date: new Date().toISOString(),
        discordId: message.author.id
    };
    
    banList[playerIdentifier] = banInfo;
    
    if (saveBanList()) {
        const embed = createEmbed('🔨 Spelare Bannad', 
            `**Spelare:** ${playerIdentifier}\n` +
            `**Anledning:** ${reason}\n` +
            `**Admin:** ${message.author.tag}\n` +
            `**Datum:** ${new Date().toLocaleString('sv-SE')}`, 0xff0000);
        
        message.reply({ embeds: [embed] });
        console.log(`🔨 Ban: ${playerIdentifier} av ${message.author.tag}`);
    } else {
        message.reply('❌ Fel vid sparande av ban!');
    }
}

async function handleUnban(message, args) {
    if (args.length < 1) {
        return message.reply('❌ Användning: `!unban <spelare_id/namn>`');
    }
    
    const identifier = args.join(' ').toLowerCase();
    let found = false;
    let unbannedPlayer = '';
    
    for (const [key, banInfo] of Object.entries(banList)) {
        if (key.toLowerCase().includes(identifier)) {
            delete banList[key];
            unbannedPlayer = key;
            found = true;
            break;
        }
    }
    
    if (found && saveBanList()) {
        const embed = createEmbed('✅ Spelare Unbannad', 
            `**Spelare:** ${unbannedPlayer}\n` +
            `**Unbannad av:** ${message.author.tag}`, 0x00ff00);
        message.reply({ embeds: [embed] });
    } else {
        message.reply(`❌ Kunde inte hitta bannad spelare: **${identifier}**`);
    }
}

async function handleBanlist(message) {
    const bans = Object.entries(banList);
    
    if (bans.length === 0) {
        return message.reply({ embeds: [createEmbed('📋 Banlist', 'Inga spelare är bannade', 0x3498db)] });
    }
    
    let description = `**📋 Banlist (${bans.length} spelare):**\n\n`;
    
    bans.slice(0, 10).forEach(([identifier, banInfo], index) => {
        description += `**${index + 1}.** ${identifier}\n`;
        description += `   **Anledning:** ${banInfo.reason}\n`;
        description += `   **Admin:** ${banInfo.admin}\n`;
        description += `   **Datum:** ${new Date(banInfo.date).toLocaleString('sv-SE')}\n\n`;
    });
    
    if (bans.length > 10) {
        description += `*... och ${bans.length - 10} fler*`;
    }
    
    const embed = createEmbed('📋 Banlist', description, 0xff9900);
    message.reply({ embeds: [embed] });
}

async function handleHelp(message) {
    const description = `
**🤖 FiveM Server Management Bot**

**Kommando:**
\`${CONFIG.PREFIX}restart\` - Starta om servern
\`${CONFIG.PREFIX}players\` - Visa online spelare  
\`${CONFIG.PREFIX}info\` - Visa serverinformation
\`${CONFIG.PREFIX}fil <filnamn>\` - Skicka fil till dina DMs
\`${CONFIG.PREFIX}search <sökterm>\` - Sök efter filer
\`${CONFIG.PREFIX}ban <id> <anledning>\` - Banna spelare
\`${CONFIG.PREFIX}unban <id>\` - Ta bort ban
\`${CONFIG.PREFIX}banlist\` - Visa banlist
\`${CONFIG.PREFIX}help\` - Visa denna hjälp

**Tips:** Filkommandon skickas till dina DMs!
    `;
    
    const embed = createEmbed('❓ Hjälp', description, 0x3498db);
    message.reply({ embeds: [embed] });
}

// Error handling
client.on('error', console.error);
client.on('warn', console.warn);

process.on('unhandledRejection', error => {
    console.error('Unhandled promise rejection:', error);
});

// Starta bot
client.login(CONFIG.BOT_TOKEN).catch(console.error);

console.log('🚀 Startar Discord bot...');