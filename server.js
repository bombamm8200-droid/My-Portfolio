const express = require('express');
const cors = require('cors');
const path = require('path');
require('dotenv').config();

const app = express();
const port = Number(process.env.PORT) || 5000;
const host = process.env.HOST || '0.0.0.0';
const distPath = path.join(__dirname, 'dist');
const renderExternalUrl = process.env.RENDER_EXTERNAL_URL;
const corsOrigins = [
  renderExternalUrl,
  process.env.CORS_ORIGIN,
  process.env.FRONTEND_ORIGIN,
  'http://localhost:3000',
  'http://127.0.0.1:3000',
  'http://localhost:5000',
  'http://127.0.0.1:5000',
].filter(Boolean);

app.set('trust proxy', 1);
app.use(
  cors({
    origin: corsOrigins.length > 0 ? corsOrigins : true,
    credentials: true,
  })
);
app.use(express.json({ limit: process.env.BODY_LIMIT || '10mb' }));
app.use(express.urlencoded({ extended: true, limit: process.env.BODY_LIMIT || '10mb' }));

app.post('/api/chat', async (req, res) => {
  try {
    const { message, history, systemPrompt, apiKey } = req.body;

    if (!apiKey) {
      return res.status(400).json({ error: 'API 키가 필요합니다.' });
    }

    if (!message) {
      return res.status(400).json({ error: '메시지가 필요합니다.' });
    }

    // Build conversation history for Gemini
    const contents = [
      // System instruction as first user message
      {
        role: 'user',
        parts: [{ text: `시스템 지시사항: ${systemPrompt}\n\n이제 대화를 시작합니다.` }],
      },
      {
        role: 'model',
        parts: [{ text: '네, 알겠습니다. 친절하게 도와드리겠습니다.' }],
      },
      // Previous conversation history
      ...history.map((msg) => ({
        role: msg.role === 'user' ? 'user' : 'model',
        parts: [{ text: msg.content }],
      })),
      // Current user message
      {
        role: 'user',
        parts: [{ text: message }],
      },
    ];

    // Call Gemini API
    const geminiResponse = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.0-flash:generateContent?key=${apiKey}`,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          contents,
          generationConfig: {
            temperature: 0.7,
            maxOutputTokens: 1024,
          },
        }),
      }
    );

    if (!geminiResponse.ok) {
      const errorData = await geminiResponse.json().catch(() => ({}));
      console.error('Gemini API error:', errorData);
      return res.status(500).json({ error: 'AI 응답 생성에 실패했습니다.' });
    }

    const data = await geminiResponse.json();
    const responseText =
      data.candidates?.[0]?.content?.parts?.[0]?.text ||
      '죄송합니다. 응답을 생성할 수 없습니다.';

    return res.json({ response: responseText });
  } catch (error) {
    console.error('Chat API error:', error);
    return res.status(500).json({ error: '서버 오류가 발생했습니다.' });
  }
});

app.use(express.static(distPath));

app.use((req, res, next) => {
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    return next();
  }

  if (req.path.startsWith('/api/')) {
    return next();
  }

  res.sendFile(path.join(distPath, 'index.html'), (error) => {
    if (error) {
      next(error);
    }
  });
});

app.listen(port, host, () => {
  console.log(`Server is running on ${host}:${port}`);
});
