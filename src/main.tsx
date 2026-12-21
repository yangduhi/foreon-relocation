import { createRoot } from 'react-dom/client';
import { registerSW } from 'virtual:pwa-register';
import App from './App.tsx';
import './index.css';

// Register Service Worker automatically with seamless background updates for iPhone & Galaxy
registerSW({ immediate: true });

createRoot(document.getElementById('root')!).render(<App />);
