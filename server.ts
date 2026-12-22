import express from 'express';
import { createServer as createViteServer } from 'vite';
import { GoogleGenAI } from '@google/genai';
import { spawn, type ChildProcess } from 'child_process';
import crypto from 'crypto';
import dotenv from 'dotenv';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

dotenv.config();

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PORT = Number(process.env.PORT || 3000);
const PYTHON_PORT = Number(process.env.PYTHON_BACKEND_PORT || 8001);
const PYTHON_ORIGIN = `http://127.0.0.1:${PYTHON_PORT}`;

let pythonProcess: ChildProcess | null = null;

function startPythonBackend(): void {
  const scriptPath = path.resolve(__dirname, 'backend', 'main.py');
  pythonProcess = spawn('python3', [scriptPath], {
    env: { ...process.env, PYTHON_BACKEND_PORT: String(PYTHON_PORT) },
    stdio: ['ignore', 'pipe', 'pipe'],
  });

  pythonProcess.stdout?.on('data', (chunk) => {
    process.stdout.write(`[py] ${chunk}`);
  });
  pythonProcess.stderr?.on('data', (chunk) => {
    process.stderr.write(`[py] ${chunk}`);
  });
  pythonProcess.on('exit', (code) => {
    console.error(`[py] exited with code ${code}`);
    pythonProcess = null;
  });
}

function getGeminiClient(): GoogleGenAI | null {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    return null;
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
  });
}

async function bootstrap() {
  startPythonBackend();

  const app = express();
  const uploadedVideosDir = path.resolve(__dirname, 'backend', 'storage', 'videos');
  fs.mkdirSync(uploadedVideosDir, { recursive: true });

  app.post(
    '/api/videos/upload',
    express.raw({ type: ['video/*', 'application/octet-stream'], limit: '120mb' }),
    (req, res) => {
      try {
        const body = req.body as Buffer;
        if (!body || !Buffer.isBuffer(body) || body.length === 0) {
          res.status(400).json({ error: 'Empty video payload' });
          return;
        }
        const rawName = decodeURIComponent(String(req.headers['x-filename'] || 'dance.mp4'));
        const extMatch = rawName.match(/\.(mp4|webm|mov|m4v)$/i);
        const ext = extMatch ? extMatch[0].toLowerCase() : '.mp4';
        const hash = crypto.createHash('sha1').update(body).digest('hex').slice(0, 16);
        const storedName = `vid_${hash}${ext}`;
        const targetPath = path.join(uploadedVideosDir, storedName);
        if (!fs.existsSync(targetPath)) {
          fs.writeFileSync(targetPath, body);
        }
        res.json({
          video_url: `/api/videos/${storedName}`,
          hash,
          size: body.length,
        });
      } catch (err) {
        res.status(500).json({ error: err instanceof Error ? err.message : 'Video upload failed' });
      }
    }
  );

  app.use('/api/videos', express.static(uploadedVideosDir));
  app.use(express.json({ limit: '50mb' }));

  // Proxy /api/py/* directly to the Python motion & rendering backend
  app.use('/api/py', async (req, res) => {
    const targetUrl = `${PYTHON_ORIGIN}${req.url}`;
    const hasBody = req.method !== 'GET' && req.method !== 'HEAD';
    const bodyPayload = hasBody ? JSON.stringify(req.body ?? {}) : undefined;

    for (let attempt = 0; attempt < 20; attempt += 1) {
      try {
        const upstream = await fetch(targetUrl, {
          method: req.method,
          headers: { 'Content-Type': 'application/json' },
          body: bodyPayload,
        });
        const text = await upstream.text();
        res.status(upstream.status);
        res.setHeader('Content-Type', upstream.headers.get('content-type') || 'application/json');
        res.send(text);
        return;
      } catch (err) {
        if (attempt < 19) {
          await new Promise((r) => setTimeout(r, 180));
          continue;
        }
        const message = err instanceof Error ? err.message : 'Python backend unavailable';
        res.status(502).json({ error: message });
      }
    }
  });

  // Server-side VLM Dance Video Understanding via @google/genai Interactions API
  app.post('/api/vlm/analyze-dance', async (req, res) => {
    const ai = getGeminiClient();
    if (!ai) {
      res.status(400).json({
        error: 'GEMINI_API_KEY is not configured in Settings > Secrets.',
      });
      return;
    }

    try {
      const { title, duration, keyframes = [], motionSummary = '' } = req.body as {
        title?: string;
        duration?: number;
        keyframes?: Array<{ t: number; imageBase64?: string }>;
        motionSummary?: string;
      };

      const contentBlocks: Array<
        | { type: 'image'; mime_type: string; data: string }
        | { type: 'text'; text: string }
      > = [];

      for (const kf of keyframes.slice(0, 6)) {
        if (kf.imageBase64) {
          const cleanBase64 = kf.imageBase64.replace(/^data:image\/\w+;base64,/, '');
          contentBlocks.push({
            type: 'image',
            mime_type: 'image/jpeg',
            data: cleanBase64,
          });
          contentBlocks.push({
            type: 'text',
            text: `Sampled frame at t=${kf.t.toFixed(2)}s`,
          });
        }
      }

      contentBlocks.push({
        type: 'text',
        text: `Analyze this dance choreography clip "${title || 'Dance Clip'}" (duration: ${Number(duration || 6).toFixed(2)}s).\nMotion kinematics summary: ${motionSummary || 'Full-body rhythmic choreography with arm waves, torso groove, and footwork.'}\nIdentify semantic dance phases, key choreographic events (spin, jump, freeze, arm wave, drop), occlusion/ambiguity risks for 2D pose extraction, and retargeting style guidance for 2D SVG characters. Do NOT invent raw pixel joint coordinates.`,
      });

      const interaction = await ai.interactions.create({
        model: 'gemini-4-hydrogen',
        system_instruction:
          'You are the Video Understanding module of VectorDance AI. Separate high-level dance semantics from pose coordinate measurement. Output concise, accurate Chinese choreography phase labels and technical retargeting observations.',
        input: contentBlocks,
        store: false,
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: {
            type: 'object',
            properties: {
              styleLabel: { type: 'string' },
              tempoEstimateBpm: { type: 'integer' },
              summary: { type: 'string' },
              phases: {
                type: 'array',
                items: {
                  type: 'object',
                  properties: {
                    name: { type: 'string' },
                    start: { type: 'number' },
                    end: { type: 'number' },
                    intensity: { type: 'string', enum: ['low', 'medium', 'high'] },
                    note: { type: 'string' },
                  },
                  required: ['name', 'start', 'end', 'intensity', 'note'],
                },
              },
              events: {
                type: 'array',
                items: {
                  type: 'object',
                  properties: {
                    t: { type: 'number' },
                    type: { type: 'string' },
                    description: { type: 'string' },
                  },
                  required: ['t', 'type', 'description'],
                },
              },
              occlusionNotes: {
                type: 'array',
                items: { type: 'string' },
              },
              retargetingAdvice: { type: 'string' },
            },
            required: [
              'styleLabel',
              'tempoEstimateBpm',
              'summary',
              'phases',
              'events',
              'occlusionNotes',
              'retargetingAdvice',
            ],
          },
        },
      });

      const rawText = interaction.output_text?.trim() || '{}';
      const parsed = JSON.parse(rawText);
      res.json({ analysis: parsed });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'VLM analysis failed';
      res.status(500).json({ error: message });
    }
  });

  const isProd = process.env.NODE_ENV === 'production';
  if (!isProd) {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  const server = app.listen(PORT, '0.0.0.0', () => {
    console.log(`[gateway] VectorDance AI listening on http://0.0.0.0:${PORT}`);
  });

  const shutdown = () => {
    server.close();
    if (pythonProcess) {
      pythonProcess.kill('SIGTERM');
    }
    process.exit(0);
  };
  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}

bootstrap();
