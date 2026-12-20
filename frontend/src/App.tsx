import { BrowserRouter, Routes, Route } from 'react-router-dom'

import TitlePage from './pages/title/TitlePage'
import LobbyPage from './pages/lobby/LobbyPage'
import RoomPage from './pages/room/RoomPage'
import SummaryPage from './pages/summary/SummaryPage'
import EndingPage from './pages/ending/EndingPage'
import ResultPage from './pages/result/ResultPage'
import TutorialPage from './pages/tutorial/TutorialPage'
import TutorialSideSelectPage from './pages/tutorial/TutorialSideSelectPage'
import TutorialFlowPage from './pages/tutorial/TutorialFlowPage'
import TutorialAttackerPlacementPage from './pages/tutorial/TutorialAttackerPlacementPage'
import TutorialCompanyPlacementPage from './pages/tutorial/TutorialCompanyPlacementPage'
import TutorialInitialScanPage from './pages/tutorial/TutorialInitialScanPage'
import TutorialAttackerPiecesPage from './pages/tutorial/TutorialAttackerPiecesPage'
import TutorialCompanyPiecesPage from './pages/tutorial/TutorialCompanyPiecesPage'
import TutorialPracticePage from './pages/tutorial/TutorialPracticePage'
import TutorialFlagPracticePage from './pages/tutorial/TutorialFlagPracticePage'
import SecurityGuidePage from './pages/security-guide/SecurityGuidePage'
import SecuritySimulationPage from './pages/security-guide/SecuritySimulationPage'
import CompanyDashboard from './pages/company/CompanyDashboard'

import './styles/global.css'
import './styles/header.css'
import './styles/footer.css'
import './App.css'

function App() {
  return (
    <BrowserRouter>
      <Routes>
        <Route path="/" element={<TitlePage />} />
        <Route path="/security-guide" element={<SecurityGuidePage />} />
        <Route path="/security-guide/simulation" element={<SecuritySimulationPage />} />
        <Route path="/summary" element={<SummaryPage />} />
        <Route path="/tutorial" element={<TutorialSideSelectPage />} />
        <Route path="/tutorial/overview" element={<TutorialPage />} />
        <Route path="/tutorial/flow" element={<TutorialFlowPage />} />
        <Route path="/tutorial/cracker/placement" element={<TutorialAttackerPlacementPage />} />
        <Route path="/tutorial/company/placement" element={<TutorialCompanyPlacementPage />} />
        <Route path="/tutorial/initial-scan" element={<TutorialInitialScanPage />} />
        <Route path="/tutorial/cracker/pieces" element={<TutorialAttackerPiecesPage />} />
        <Route path="/tutorial/company/pieces" element={<TutorialCompanyPiecesPage />} />
        <Route path="/tutorial/flag-practice" element={<TutorialFlagPracticePage />} />
        <Route path="/tutorial/practice" element={<TutorialPracticePage />} />
        <Route path="/ending" element={<EndingPage />} />
        <Route path="/result" element={<ResultPage />} />
        <Route path="/lobby" element={<LobbyPage />} />
        <Route path="/room/:roomId" element={<RoomPage />} />
        <Route path="/room/:roomId/company" element={<CompanyDashboard />} />
      </Routes>
    </BrowserRouter>
  )
}

export default App
