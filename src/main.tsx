import { createRoot } from 'react-dom/client';
import App from './App';
import './styles.css';

// Reload always opens the world selector. A scroll offset from the previous
// workspace can otherwise hide the resume cards once browser loading finishes.
history.scrollRestoration = 'manual';
createRoot(document.getElementById('root')!).render(<App/>);
