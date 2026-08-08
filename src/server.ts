import express from 'express';
import cors from 'cors';
import dotenv from 'dotenv';
import scanRoutes from './routes/scan.routes';
import findingRoutes from './routes/finding.routes';

// Load environment variables
dotenv.config();

const app = express();
const port = process.env.PORT || 5000;

// Enable CORS and parse JSON with limits suitable for base64 screenshots
app.use(cors());
app.use(express.json({ limit: '50mb' }));
app.use(express.urlencoded({ limit: '50mb', extended: true }));

// Request logger middleware
app.use((req, res, next) => {
  const start = Date.now();
  res.on('finish', () => {
    const duration = Date.now() - start;
    console.log(`[API] ${req.method} ${req.originalUrl} - status: ${res.statusCode} (${duration}ms)`);
  });
  next();
});

// Register REST API endpoints
app.use('/api', scanRoutes);
app.use('/api', findingRoutes);

// General health check
app.get('/health', (req, res) => {
  res.json({ 
    status: 'OK', 
    timestamp: new Date(),
    service: 'a11yguard-backend'
  });
});

// Global Error Handler
app.use((err: any, req: express.Request, res: express.Response, next: express.NextFunction) => {
  console.error('Unhandled Application Error:', err);
  res.status(500).json({ error: 'Internal Server Error' });
});

// Startup listener
app.listen(port, () => {
  console.log(`🚀 A11yGuard AI server running on http://localhost:${port}`);
});
export default app;
