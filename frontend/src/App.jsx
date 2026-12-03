import { BrowserRouter, Navigate, Route, Routes } from "react-router-dom";
import Welcome from "./pages/Welcome";
import Join from "./pages/Join";
import Feed from "./pages/Feed";
import Learning from "./pages/Learning";
import Results from "./pages/Results";
import Verification from "./pages/Verification";
import Present from "./pages/Present";
import AdminDashboard from "./components/AdminDashboard";

export default function App() {
  return (
    <BrowserRouter>
      <Routes>
        <Route path="/" element={<Welcome />} />
        <Route path="/join/:code" element={<Join />} />
        <Route path="/feed/:sessionId" element={<Feed />} />
        <Route path="/learning/:sessionId" element={<Learning />} />
        <Route path="/results/:sessionId" element={<Results />} />
        <Route path="/verify/:sessionId" element={<Verification />} />
        <Route path="/admin" element={<AdminDashboard />} />
        <Route path="/present/:experimentId" element={<Present />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </BrowserRouter>
  );
}
