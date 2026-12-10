import { createRoot } from 'react-dom/client'
import './index.css'
import App from './SearchIntentInterceptor.jsx'
import TopicalAuthority from './topical/TopicalAuthority.jsx'
const topical = window.location.pathname.startsWith('/topical') || new URLSearchParams(window.location.search).get('mode') === 'topical'
createRoot(document.getElementById('root')).render(topical ? <TopicalAuthority /> : <App />)
