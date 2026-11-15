import { Navigate, Route, Routes } from "react-router-dom";
import Layout from "./components/Layout";
import Board from "./pages/Board";
import CompanyPage from "./pages/CompanyPage";
import Entry from "./pages/Entry";
import Scorecard from "./pages/Scorecard";
import Guide from "./pages/Guide";
import Login from "./pages/Login";
import { FigurePage, KpiPage } from "./pages/Detail";
import Overview from "./pages/analytics/Overview";
import Sales from "./pages/analytics/Sales";
import Profit from "./pages/analytics/Profit";
import Cash from "./pages/analytics/Cash";
import Projects from "./pages/analytics/Projects";
import People from "./pages/analytics/People";

export default function App() {
  return (
    <Routes>
      <Route path="/login" element={<Login />} />
      <Route element={<Layout />}>
        <Route index element={<Board />} />
        <Route path="c/:slug" element={<CompanyPage />} />
        <Route path="c/:slug/top/:code" element={<FigurePage />} />
        <Route path="c/:slug/kpi/:category" element={<KpiPage />} />
        <Route path="entry" element={<Entry />} />
        <Route path="scorecard" element={<Scorecard />} />
        <Route path="guide" element={<Guide />} />
        <Route path="a" element={<Overview />} />
        <Route path="a/sales" element={<Sales />} />
        <Route path="a/profit" element={<Profit />} />
        <Route path="a/cash" element={<Cash />} />
        <Route path="a/projects" element={<Projects />} />
        <Route path="a/people" element={<People />} />
      </Route>
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}
