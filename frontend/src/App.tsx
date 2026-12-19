import { BrowserRouter, Routes, Route } from 'react-router-dom'

import TitlePage from './pages/title/TitlePage'
import LobbyPage from './pages/lobby/LobbyPage'
import RoomPage from './pages/room/RoomPage'
import SummaryPage from './pages/summary/SummaryPage'

import './styles/global.css'
import './styles/header.css'
import './styles/footer.css'
import './App.css'

function App() {
  return (
    <BrowserRouter>
      <Routes>
        <Route path="/" element={<TitlePage />} />
        <Route path="/summary" element={<SummaryPage />} />
        <Route path="/lobby" element={<LobbyPage />} />
        <Route path="/room/:roomId" element={<RoomPage />} />
      </Routes>
    </BrowserRouter>
  )
}

export default App
