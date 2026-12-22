import { registerBuiltinCharacterAssets } from '@vectordance/character-assets';
import { createRoot } from 'react-dom/client';
import App from './app/App.tsx';
import './styles/index.css';

registerBuiltinCharacterAssets();

createRoot(document.getElementById('root')!).render(<App />);
