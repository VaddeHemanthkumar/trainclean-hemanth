import { Amplify } from 'aws-amplify';
import { createRoot } from 'react-dom/client';
import App from './App.tsx';
import './index.css';

/**
 * Configure Amplify when amplify_outputs.json is present (cloud deployments).
 *
 * We use fetch() instead of a static/dynamic import so Vite does not try to
 * resolve the file at build time — it only exists after `npx ampx pipeline-deploy`
 * or `npx ampx sandbox` runs. A 404 means we are in demo/local mode; the app
 * starts normally either way.
 */
async function bootstrap() {
  try {
    const res = await fetch('/amplify_outputs.json');
    if (res.ok) {
      const outputs = await res.json();
      Amplify.configure(outputs);
    }
    // 404 → no amplify_outputs.json → demo mode, skip configure
  } catch {
    // Network error or JSON parse failure → demo mode, skip configure
  }

  createRoot(document.getElementById('root')!).render(<App />);
}

bootstrap();
