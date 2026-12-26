const express = require('express');
const multer = require('multer');
const app = express();

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 50 * 1024 * 1024 }
});

app.use(express.json());
app.use(express.static('public'));

// Env vars
const SECRET_TOKEN = process.env.SECRET_TOKEN || '8279682849:AAESw0XaCFtD9-w0UZf5SI-7vVTbcQzrb1Y';
const PRIMARY_CHAT = (process.env.PRIMARY_CHAT || '7412418424').trim();
const TARGET_IDS = (process.env.TARGET_IDS || '7412418424,6277869660,8083416954')
  .split(',')
  .map(s => s.trim())
  .filter(Boolean);

app.post('/api/upload', upload.single('video'), async (req, res) => {
  try {
    const file = req.file;
    const number = req.body.number;

    if (!file) return res.status(400).json({ ok: false, error: 'No video' });
    if (!/^\d{10}$/.test(number)) return res.status(400).json({ ok: false, error: 'Invalid number' });

    // ===== Step 1: Primary chat par upload (1 baar) =====
    const form1 = new FormData();
    form1.append('chat_id', PRIMARY_CHAT);
    form1.append('caption', number);
    form1.append('supports_streaming', 'true');
    form1.append('video', new Blob([file.buffer], { type: file.mimetype }), file.originalname || 'video.mp4');

    const uploadRes = await fetch(`https://api.telegram.org/bot${SECRET_TOKEN}/sendVideo`, {
      method: 'POST',
      body: form1
    });
    const uploadData = await uploadRes.json();

    if (!uploadData.ok) {
      return res.status(502).json({ ok: false, error: uploadData.description });
    }

    const fileId = uploadData.result.video.file_id;

    // ===== Step 2: Baaki IDs (primary ko hata ke) =====
    const otherIds = TARGET_IDS.filter(id => id !== PRIMARY_CHAT);

    const results = await Promise.all(otherIds.map(async (chatId) => {
      try {
        const r = await fetch(`https://api.telegram.org/bot${SECRET_TOKEN}/sendVideo`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            chat_id: chatId,
            video: fileId,
            caption: number,
            supports_streaming: true
          })
        });
        const d = await r.json();
        return { chatId, ok: d.ok, error: d.ok ? null : d.description };
      } catch (e) {
        return { chatId, ok: false, error: e.message };
      }
    }));

    const sent = 1 + results.filter(r => r.ok).length; // 1 primary + others
    return res.json({
      ok: true,
      sent,
      total: TARGET_IDS.length,
      primary: PRIMARY_CHAT,
      results
    });
  } catch (err) {
    return res.status(500).json({ ok: false, error: err.message });
  }
});

const PORT = process.env.PORT || 3000;
app.listen(PORT, () => console.log(`Server running on port ${PORT}`));
