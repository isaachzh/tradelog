import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import { TradeProvider } from './context/TradeContext';
import { Layout } from './components/Layout';
import Executions from './pages/Executions';
import Performance from './pages/Performance';
import Calendar from './pages/Calendar';
import Settings from './pages/Settings';
import Overview from './pages/Overview';

export default function App() {
  return (
    <TradeProvider>
      <BrowserRouter>
        <Routes>
          <Route path="/" element={<Layout />}>
            <Route index element={<Executions />} />
            <Route path="overview" element={<Overview />} />
            <Route path="performance" element={<Performance />} />
            <Route path="calendar" element={<Calendar />} />
            <Route path="settings" element={<Settings />} />
            <Route path="*" element={<Navigate to="/" replace />} />
          </Route>
        </Routes>
      </BrowserRouter>
    </TradeProvider>
  );
}
