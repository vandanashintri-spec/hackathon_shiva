import { createRoot } from 'react-dom/client';
import { GisDashboard } from './GisDashboard';
import 'leaflet/dist/leaflet.css';
import './styles.css';
createRoot(document.getElementById('root')!).render(<GisDashboard/>);
