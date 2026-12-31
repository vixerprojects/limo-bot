const axios = require('axios');

async function searchDuckDuckGo(query) {
  const res = await axios.get('https://api.duckduckgo.com/', {
    params: { q: query, format: 'json', no_html: 1, skip_disambig: 1 },
    timeout: 12000,
    headers: { 'User-Agent': 'LimoBot/1.0' }
  });
  const d = res.data || {};
  const related = [];
  for (const item of d.RelatedTopics || []) {
    if (item.Text && item.FirstURL) {
      related.push({ title: item.Text.slice(0, 90), url: item.FirstURL });
    } else if (Array.isArray(item.Topics)) {
      for (const sub of item.Topics) {
        if (sub.Text && sub.FirstURL) {
          related.push({ title: sub.Text.slice(0, 90), url: sub.FirstURL });
        }
      }
    }
    if (related.length >= 4) break;
  }
  return {
    heading: d.Heading || '',
    summary: d.AbstractText || '',
    url: d.AbstractURL || '',
    related
  };
}

async function searchWikipedia(query) {
  const searchRes = await axios.get('https://en.wikipedia.org/w/api.php', {
    params: {
      action: 'query',
      list: 'search',
      srsearch: query,
      srlimit: 3,
      format: 'json',
      origin: '*'
    },
    timeout: 12000,
    headers: { 'User-Agent': 'LimoBot/1.0' }
  });
  const hits = searchRes.data?.query?.search || [];
  if (!hits.length) return null;

  const topTitle = hits[0].title;
  const sumRes = await axios.get(
    `https://en.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(topTitle)}`,
    { timeout: 12000, headers: { 'User-Agent': 'LimoBot/1.0' } }
  );
  const s = sumRes.data || {};
  return {
    title: s.title || topTitle,
    description: s.description || '',
    summary: s.extract || '',
    url: s.content_urls?.desktop?.page || `https://en.wikipedia.org/wiki/${encodeURIComponent(topTitle)}`,
    thumbnail: s.thumbnail?.source || null,
    more: hits.slice(1).map((h) => ({
      title: h.title,
      url: `https://en.wikipedia.org/wiki/${encodeURIComponent(h.title.replace(/ /g, '_'))}`
    }))
  };
}

async function handleSearchCommand({ sock, from, msg, reply, args, botName }) {
  const label = botName || 'Limo Bot';
  const query = String(args || '').trim();
  if (!query) {
    return reply(
      `🔎 *${label} Search*\n` +
      `━━━━━━━━━━━━━━━━\n` +
      `💡 Usage: *.google* <anything>  (or *.g* / *.wiki*)\n` +
      `Example: _.google Sri Lanka_`
    );
  }

  const statusMsg = await sock.sendMessage(from, {
    text: `🔎 *Searching...*\n━━━━━━━━━━━━━━━━\n📝 Query: _${query}_`
  }, { quoted: msg });

  const updateStatus = async (text) => {
    try {
      await sock.sendMessage(from, { text, edit: statusMsg.key });
    } catch {
      await sock.sendMessage(from, { text }, { quoted: msg });
    }
  };

  try {
    const [ddg, wiki] = await Promise.all([
      searchDuckDuckGo(query).catch(() => null),
      searchWikipedia(query).catch(() => null)
    ]);

    const title = wiki?.title || ddg?.heading || query;
    const summary = (ddg?.summary || wiki?.summary || '').trim();
    const mainUrl = wiki?.url || ddg?.url || `https://www.google.com/search?q=${encodeURIComponent(query)}`;
    const desc = wiki?.description ? `_${wiki.description}_\n` : '';

    const links = [];
    if (wiki?.more?.length) links.push(...wiki.more);
    if (ddg?.related?.length) links.push(...ddg.related);
    const topLinks = links.slice(0, 4);

    if (!summary && !topLinks.length) {
      return updateStatus(
        `🔎 *Search Results for:* _${query}_\n` +
        `━━━━━━━━━━━━━━━━\n` +
        `🔗 Google Search: ${mainUrl}`
      );
    }

    let card = `🔎 *${title}*\n` + desc + `━━━━━━━━━━━━━━━━\n`;
    if (summary) card += `${summary.slice(0, 900)}\n\n`;
    card += `🌐 *Link:* ${mainUrl}\n`;
    if (topLinks.length) {
      card += `\n📌 *Related:*\n` + topLinks.map((l, i) => `${i + 1}. ${l.title}\n   ${l.url}`).join('\n');
    }
    card += `\n\n✨ Search by *${label}*`;

    if (wiki?.thumbnail) {
      try {
        const imgRes = await axios.get(wiki.thumbnail, {
          responseType: 'arraybuffer',
          timeout: 12000,
          headers: { 'User-Agent': 'LimoBot/1.0' }
        });
        await sock.sendMessage(from, {
          image: Buffer.from(imgRes.data),
          caption: card.slice(0, 1000)
        }, { quoted: msg });
        return updateStatus(`✅ *Search Completed!* — _${title}_`);
      } catch {
        // Fallback to text card if thumbnail download fails
      }
    }

    return updateStatus(card);
  } catch (err) {
    return updateStatus(`❌ *Search Failed:*\n_${err.message.split('\n')[0]}_`);
  }
}

module.exports = { handleSearchCommand };