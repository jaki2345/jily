import { createRoot } from 'react-dom/client';
import '@fontsource-variable/vazirmatn';
import App from './App';
import { ErrorBoundary } from './components/ui';
import './styles.css';
createRoot(document.getElementById('root')!).render(<ErrorBoundary label="main"><App /></ErrorBoundary>);
