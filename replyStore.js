const pending = new Map();

async function askReply(sock, from, quotedMsg, text, onReply) {
  const sent = await sock.sendMessage(from, { text }, { quoted: quotedMsg });
  if (sent?.key?.id) {
    if (pending.size > 100) pending.delete(pending.keys().next().value);
    pending.set(sent.key.id, onReply);
  }
}

async function handleQualityReply(sock, msg) {
  const quotedId = msg.message?.extendedTextMessage?.contextInfo?.stanzaId;
  if (!quotedId || !pending.has(quotedId)) return false;

  const text = (
    msg.message?.extendedTextMessage?.text ||
    msg.message?.conversation ||
    ''
  ).trim();

  if (!/^[1-9]$/.test(text)) return false;

  const handler = pending.get(quotedId);
  pending.delete(quotedId);
  await handler(Number(text), msg);
  return true;
}

module.exports = { askReply, handleQualityReply };
