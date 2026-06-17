import { Navigate, Route, Routes } from "react-router-dom";
import Overview from "./pages/Overview";
import UploadPage from "./pages/Upload";
import MetadataParser from "./pages/MetadataParser";
import CanonicalJson from "./pages/CanonicalJson";
import Relationships from "./pages/Relationships";
import ConceptMapping from "./pages/ConceptMapping";
import KnowledgeGraph from "./pages/KnowledgeGraph";
import Verification from "./pages/Verification";
import CertificatePage from "./pages/Certificate";
import Lineage from "./pages/Lineage";
import BusinessSpec from "./pages/BusinessSpec";
import Workflows from "./pages/Workflows";
import Ontology from "./pages/Ontology";
import InfoPage from "./pages/InfoPage";
import GraphDatabase from "./pages/GraphDatabase";

export default function App() {
  return (
    <Routes>
      <Route path="/" element={<Overview />} />
      <Route path="/upload" element={<UploadPage />} />
      <Route path="/parser" element={<MetadataParser />} />
      <Route path="/canonical" element={<CanonicalJson />} />
      <Route path="/relationships" element={<Relationships />} />
      <Route path="/classification" element={<ConceptMapping />} />
      <Route path="/graph" element={<KnowledgeGraph />} />
      <Route path="/ontology" element={<Ontology />} />
      <Route path="/falkordb" element={<GraphDatabase />} />
      <Route path="/validation" element={<Verification />} />
      <Route path="/certificate" element={<CertificatePage />} />
      <Route path="/lineage" element={<Lineage />} />
      <Route path="/brd" element={<BusinessSpec />} />
      <Route path="/workflows" element={<Workflows />} />
      <Route path="/docs" element={<InfoPage variant="docs" />} />
      <Route path="/settings" element={<InfoPage variant="settings" />} />
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}
