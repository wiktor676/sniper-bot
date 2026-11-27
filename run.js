require('dotenv').config();
const TOKEN = process.env.DISCORD_TOKEN;

const axios = require('axios');
const { 
    Client, 
    GatewayIntentBits, 
    ActionRowBuilder, 
    ButtonBuilder, 
    ButtonStyle, 
    EmbedBuilder,
    ChannelType,
    PermissionsBitField
} = require('discord.js');
const http = require('http');

const PORT = process.env.PORT || 8080;
const SERVICE_URL = process.env.RENDER_EXTERNAL_URL || `http://localhost:${PORT}`;

// Simple HTTP server to keep the bot alive on Render / UptimeRobot
const server = http.createServer((req, res) => {
    res.writeHead(200, { 'Content-Type': 'text/plain' });
    res.end('Multi-Platform Tip Rain Monitor & Ticket Bot is running 24/7!\n');
});

server.listen(PORT, () => {
    console.log(`[SYS] HTTP server listening on port ${PORT}`);
    console.log(`[SYS] Service URL: ${SERVICE_URL}`);
});

const client = new Client({
    intents: [
        GatewayIntentBits.Guilds,
        GatewayIntentBits.GuildMessages,
        GatewayIntentBits.MessageContent,
        GatewayIntentBits.GuildMembers
    ]
});

const CHANNELS = {
    DONUTDROP_ALERT: '1565799962934251653',
    DONUTDSURGE_ALERT: '1565800116663623710',
    DONUTSTAKE_ALERT: '1565879909870735430',
    ROLE_SELECT: '1565826447833170122',
    TICKET_PANEL: '1566427140138868786'
};

const CATEGORIES = {
    TICKET_CATEGORY: '1566194828545364059'
};

const ROLES = {
    DONUTDROP_PING: '1565836541597851748',
    DONUTSURGE_PING: '1565836388128133342',
    DONUTSTAKE_PING: '1565882472607129801',
    AUTO_ROLE: '1565837276322463806',
    GIVEAWAY_WINNER: '1566429754159013919'
};

const activeGiveaways = new Map();

const DONUTDROP_CONFIG = {
    url: 'https://donutdrop.net/api/rain',
    headers: {
        'Accept': '*/*',
        'Cookie': 'connect.sid=s%3AAv3jegRdlp2qM8hNWN1pQB4oEXemk_W5.K%2BuJ9jaj2FeIOcUCbSLgfl2mwNy98XMOuZGRIYaITFs; dd_dev=4a-Hedj5R1ZJFp4K9JP9qLmH',
        'Referer': 'https://donutdrop.net/account/fairness',
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/156.0.0.0 Safari/537.36 Edg/156.0.0.0'
    }
};

const DONUTDSURGE_CONFIG = {
    url: 'https://donutsurge.com/api/rain',
    headers: {
        'Accept': '*/*',
        'Cookie': 'donutsurge_session=f1d48ddfb1a4f56a06a00c3a966630395ae93584debe5dd78a22b85d400a3c45; donutsurge_browser=4f3aea6d-75d2-4a09-ad13-78ff04301739; cf_clearance=CssexDc7RjWA_gOm2SH1o9daGnNyJln8BaAE1h6uf0LgG4blKcu0mKE9sdT9BmQPWT1uyvRnkI7dPlGRWQiknD4ecaveEI2fDd6tUeuAgagcOfa-cntEHgaCVj5QvsvelD2CiNpWQ0eb7DFhK85SSM6hIWiSJ94fPLThW0YbfbaA6KbB8Py6xR3Fo0y-iFSzAj0zdpoE0hItlmgz0lgGV4GBWkDN7oxGJcqHlcUy4cCCWbcDxOfnE05ixitKejxNK3u4M_VDXPbjf-YlqS57sk8VQOvRWcY81E8i9d0SBWKMtBOHImVlCX_7',
        'Referer': 'https://donutsurge.com/',
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/156.0.0.0 Safari/537.36 Edg/156.0.0.0'
    }
};

const DONUTSTAKE_CONFIG = {
    url: 'https://api.donutstake.com/rain/info',
    headers: {
        'Accept': '*/*',
        'Referer': 'https://donutstake.com/',
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/156.0.0.0 Safari/537.36 Edg/156.0.0.0'
    }
};

const activeRainMessageIds = { donutdrop: null, donutsurge: null, donutstake: null };
const lastRefreshTimestamp = { donutdrop: 0, donutsurge: 0, donutstake: 0 };

function formatDonutsurgeData(data) {
    const openData = data.open || data.rain || data;
    const rawPot = openData.amount || openData.pot || data.pot || 0;
    const pot = rawPot > 1000000 ? (rawPot / 1000000000).toFixed(1) + 'B Money' : (rawPot > 1000 ? (rawPot / 1000000).toFixed(1) + 'M Money' : rawPot + ' Money');
    
    let timeLeftString = '';
    let timeString = 'Unknown';
    const remainingMs = openData.remainingMs || openData.endsIn || 0;

    if (remainingMs > 0) {
        const closeDate = new Date(Date.now() + remainingMs);
        timeString = closeDate.toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit', hour12: false, timeZone: 'UTC' });

        const diffMs = closeDate - new Date();
        if (diffMs > 0) {
            const diffMins = Math.floor(diffMs / 60000);
            const diffSecs = Math.floor((diffMs % 60000) / 1000);
            timeLeftString = diffMins > 0 ? ` (${diffMins} min left)` : ` (${diffSecs}s left)`;
        } else {
            timeLeftString = ` (Ending now)`;
        }
    }

    return `<@&${ROLES.DONUTSURGE_PING}>\n` +
            `> 🎁 **DONUTSURGE TIP RAIN IS ACTIVE!**\n` +
            `> ═════════════════════════════\n` +
            `> 💰 **Pool Amount:** \`${pot}\`\n` +
            `> ⏳ **Ends At:** \`${timeString}\` *${timeLeftString}*\n` +
            `> ═════════════════════════════`;
}

function formatDonutstakeData(data) {
    const rawPot = data.poolAmount || 0;
    const pot = rawPot > 1000000 ? (rawPot / 1000000000).toFixed(1) + 'B Money' : (rawPot > 1000 ? (rawPot / 1000000).toFixed(1) + 'M Money' : rawPot + ' Money');
    
    let timeLeftString = '';
    let timeString = 'Unknown';
    const endsAtTimestamp = data.rainEndsAt || data.nextRainAt || 0;

    if (endsAtTimestamp > 0) {
        const closeDate = new Date(endsAtTimestamp);
        if (!isNaN(closeDate.getTime())) {
            timeString = closeDate.toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit', hour12: false, timeZone: 'UTC' });
            const diffMs = closeDate - Date.now();
            if (diffMs > 0) {
                const diffMins = Math.floor(diffMs / 60000);
                const diffSecs = Math.floor((diffMs % 60000) / 1000);
                timeLeftString = diffMins > 0 ? ` (${diffMins} min left)` : ` (${diffSecs}s left)`;
            } else {
                timeLeftString = ` (Ending now)`;
            }
        }
    }

    return `<@&${ROLES.DONUTSTAKE_PING}>\n` +
            `> 🎁 **DONUTSTAKE TIP RAIN IS ACTIVE!**\n` +
            `> ═════════════════════════════\n` +
            `> 💰 **Pool Amount:** \`${pot}\`\n` +
            `> ⏳ **Ends At:** \`${timeString}\` *${timeLeftString}*\n` +
            `> ═════════════════════════════`;
}

function formatStandardRainData(rainObj, data, platformName, roleId) {
    const rawPot = rainObj.potRaw || rainObj.pool || data.amount || rainObj.amount || rainObj.pot || 0;
    const pot = rawPot > 1000000 ? (rawPot / 1000000000).toFixed(1) + 'B Money' : (rawPot > 1000 ? (rawPot / 1000000).toFixed(1) + 'M Money' : rawPot + ' Money');
    
    let timeString = 'Unknown';
    let timeLeftString = '';

    const closesAtTime = rainObj.closesAt || rainObj.endsAt || data.endsIn || rainObj.expiresAt;
    if (closesAtTime) {
        let closeDate;
        if (typeof closesAtTime === 'number' && closesAtTime < 86400000) {
            closeDate = new Date(Date.now() + closesAtTime);
        } else {
            closeDate = new Date(closesAtTime);
        }

        if (!isNaN(closeDate.getTime())) {
            timeString = closeDate.toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit', hour12: false, timeZone: 'UTC' });
            
            const diffMs = closeDate - new Date();
            if (diffMs > 0) {
                const diffMins = Math.floor(diffMs / 60000);
                const diffSecs = Math.floor((diffMs % 60000) / 1000);
                timeLeftString = diffMins > 0 ? ` (${diffMins} min left)` : ` (${diffSecs}s left)`;
            } else {
                timeLeftString = ` (Ending now)`;
            }
        } else {
            timeString = closesAtTime;
        }
    }

    return `<@&${roleId}>\n` +
            `> 🎁 **${platformName.toUpperCase()} TIP RAIN IS ACTIVE!**\n` +
            `> ═════════════════════════════\n` +
            `> 💰 **Pool Amount:** \`${pot}\`\n` +
            `> ⏳ **Ends At:** \`${timeString}\` *${timeLeftString}*\n` +
            `> ═════════════════════════════`;
}

async function sendRoleSelectPanel() {
    try {
        const roleChannel = await client.channels.fetch(CHANNELS.ROLE_SELECT);
        if (!roleChannel) return;

        const messages = await roleChannel.messages.fetch({ limit: 10 });
        const existingPanel = messages.find(m => m.author.id === client.user.id && m.components.length > 0);

        const embed = new EmbedBuilder()
            .setColor(0x5865F2)
            .setTitle('🔔 Pick Your Notification Roles')
            .setDescription('Select which tip rain events you want to be pinged for:')
            .addFields(
                { name: '💎 DonutDrop', value: 'Get pinged when a tip rain starts on DonutDrop.', inline: false },
                { name: '⚡ DonutSurge', value: 'Get pinged when a tip rain starts on DonutSurge.', inline: false },
                { name: '🌧️ DonutStake', value: 'Get pinged when a tip rain starts on DonutStake.', inline: false }
            );

        const row = new ActionRowBuilder().addComponents(
            new ButtonBuilder()
                .setCustomId('role_donutdrop')
                .setLabel('DonutDrop')
                .setStyle(ButtonStyle.Success)
                .setEmoji('💎'),
            new ButtonBuilder()
                .setCustomId('role_donutsurge')
                .setLabel('DonutSurge')
                .setStyle(ButtonStyle.Danger)
                .setEmoji('⚡'),
            new ButtonBuilder()
                .setCustomId('role_donutstake')
                .setLabel('DonutStake')
                .setStyle(ButtonStyle.Secondary)
                .setEmoji('🌧️')
        );

        if (existingPanel) {
            await existingPanel.edit({ embeds: [embed], components: [row] });
        } else {
            await roleChannel.send({ embeds: [embed], components: [row] });
        }
    } catch (err
