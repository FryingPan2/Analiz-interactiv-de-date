import { Navigate, Route, Routes } from 'react-router-dom';
import Layout from './components/Layout.jsx';
import ProtectedRoute from './components/ProtectedRoute.jsx';
import BenchmarkPage from './pages/BenchmarkPage.jsx';
import DatasetExplorerPage from './pages/DatasetExplorerPage.jsx';
import DatasetsPage from './pages/DatasetsPage.jsx';
import LoginPage from './pages/LoginPage.jsx';
import SavedAnalysesPage from './pages/SavedAnalysesPage.jsx';

export default function App() {
  return (
    <Routes>
      <Route path="/login" element={<LoginPage />} />

      <Route element={<ProtectedRoute />}>
        <Route element={<Layout />}>
          <Route index element={<DatasetsPage />} />
          <Route path="datasets/:datasetId" element={<DatasetExplorerPage />} />
          <Route path="analyses" element={<SavedAnalysesPage />} />
          <Route path="benchmark" element={<BenchmarkPage />} />
        </Route>
      </Route>

      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}
