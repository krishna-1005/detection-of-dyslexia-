import React, { useState, useEffect, useRef } from "react";
import { useNavigate } from "react-router-dom";
import "./DetectPage.css";
import "../dashboard/Dashboard.css";
import Navbar from "../dashboard/Navbar";
import Sidebar from "../dashboard/Sidebar";
import FocusRuler from "../reader/FocusRuler";
import ReportGenerator from "../analytics/ReportGenerator";
import ResultDisplay from "./ResultDisplay";
import ScreeningDisclaimer from "../dashboard/ScreeningDisclaimer";
import { useAuth } from "../auth/AuthContext";
import { fetchWithAuth } from "../../services/api";

const DetectPage = () => {
  const navigate = useNavigate();
  const { currentUser } = useAuth();
  const user = currentUser;
  const [text, setText] = useState("");
  const [result, setResult] = useState(null);
  const [loading, setLoading] = useState(false);
  const [isDyslexiaFriendly, setIsDyslexiaFriendly] = useState(false);
  const [fontSize, setFontSize] = useState(18);
  const [letterSpacing, setLetterSpacing] = useState("normal");
  const [lineHeight, setLineHeight] = useState("1.6");
  const [isOvercrowdingSimActive, setIsOvercrowdingSimActive] = useState(false);
  const [colorOverlay, setColorOverlay] = useState("none");
  const [isFocusRulerActive, setIsFocusRulerActive] = useState(false);
  const [showDropdown, setShowDropdown] = useState(false);
  const resultsRef = useRef(null);
  const fileInputRef = useRef(null);

  useEffect(() => {
    if (result && resultsRef.current) {
      resultsRef.current.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  }, [result]);

  const handleFileUpload = async (e) => {
    const file = e.target.files[0];
    if (!file) return;
    
    setLoading(true);
    const formData = new FormData();
    formData.append("file", file);
    
    try {
      const response = await fetchWithAuth("/api/upload", {
        method: "POST",
        body: formData,
      });
      const data = await response.json();
      if (response.ok) {
        setText(data.text || "");
      } else {
        alert(data.error || "Failed to read file.");
      }
    } catch (error) {
      alert("Error contacting file processing engine.");
    } finally {
      setLoading(false);
      e.target.value = "";
    }
  };

  const handleAnalyze = async () => {
    if (!text || !text.trim()) return;
    setLoading(true);
    setResult(null);
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 20000);
    try {
      const response = await fetchWithAuth("/api/analyze", {
        method: "POST",
        body: JSON.stringify({ text }),
        signal: controller.signal,
      });
      const data = await response.json();
      setResult(data);
      
      const score = Math.round((data.risk_score || 0) * 100);
      const riskLevel = score > 60 ? "High" : score > 35 ? "Moderate" : "Low";
      const now = new Date();
      const formattedDate = now.toLocaleDateString() + " " + now.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
      
      const newEntry = {
        id: Date.now(),
        date: formattedDate,
        isoDate: now.toISOString(),
        type: "Linguistic Text Analysis",
        score: score,
        riskLevel: riskLevel,
        status: "Completed",
        details: data
      };

      const uidKey = currentUser?.uid ? `cognilex_history_${currentUser.uid}` : "cognilex_history";
      const uidHist = JSON.parse(localStorage.getItem(uidKey) || "[]");
      localStorage.setItem(uidKey, JSON.stringify([newEntry, ...uidHist]));

      const globalHist = JSON.parse(localStorage.getItem("cognilex_history") || "[]");
      localStorage.setItem("cognilex_history", JSON.stringify([newEntry, ...globalHist]));

      // Sync history in background so UI updates immediately without waiting on persistence
      fetchWithAuth("/api/history", {
        method: "POST",
        body: JSON.stringify(newEntry)
      }).catch((err) => {
        console.warn("Could not post history to backend:", err);
      });
    } catch (error) {
      if (error?.name === "AbortError") {
        alert("Diagnostic engine timed out after 20s. Please ensure the backend server on Port 5000 is running.");
      } else {
        alert("Error contacting diagnostic engine.");
      }
    } finally {
      clearTimeout(timeoutId);
      setLoading(false);
    }
  };

  const storageKey = currentUser?.uid ? `cognilex_history_${currentUser.uid}` : "cognilex_history";
  const history = JSON.parse(localStorage.getItem(storageKey) || localStorage.getItem("cognilex_history") || "[]");

  return (
    <div className={`page-container kids-page-bg ${isDyslexiaFriendly ? "dyslexia-friendly" : ""}`} style={{ minHeight: '100vh', background: 'radial-gradient(circle at 10% 20%, rgba(255, 242, 210, 0.5) 0%, rgba(224, 247, 250, 0.5) 50%, rgba(243, 229, 245, 0.5) 100%)' }}>
      <Navbar user={user} showDropdown={showDropdown} setShowDropdown={setShowDropdown} />
      <FocusRuler isActive={isFocusRulerActive} />

      <div className="dashboard-layout" style={{ display: 'flex' }}>
        <Sidebar />

        <main className="main-content" style={{ flex: 1 }}>
          <header className="medical-header" style={{ marginBottom: '2rem' }}>
            <span className="title-kids-badge" style={{ fontSize: '0.85rem', padding: '4px 12px', marginBottom: '0.4rem', display: 'inline-block' }}>✨ Spelling Pattern Quest</span>
            <h1 style={{ fontSize: '2.2rem', fontWeight: 900, color: '#2f3542', margin: 0, fontFamily: 'var(--kids-font-display, "Fredoka", sans-serif)' }}>
              📝 Written Spelling Pattern Analyzer 🎈
            </h1>
            <p style={{ color: '#57606f', fontSize: '0.95rem', marginTop: '0.4rem', fontWeight: 600 }}>
              Input writing samples or upload document files (.pdf, .docx, .txt) for AI-powered spelling pattern analysis & visual focus tools!
            </p>
            <div style={{ marginTop: '0.75rem' }}>
              <ScreeningDisclaimer compact />
            </div>
          </header>

          <section className="medical-card" style={{ marginBottom: '2rem' }}>
            <div className="detect-header-row">
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                <h3 style={{ fontSize: '1.1rem', fontWeight: 700, color: 'var(--lf-text-primary)' }}>Session Clinical Sample</h3>
                <span className="badge badge-info">{text.split(/\s+/).filter(Boolean).length} words</span>
              </div>
              <button className="btn-secondary" onClick={() => fileInputRef.current.click()}>
                📄 Upload File (.pdf, .docx, .txt)
              </button>
              <input type="file" ref={fileInputRef} style={{ display: 'none' }} accept=".txt,.pdf,.docx" onChange={handleFileUpload} />
            </div>

            <textarea 
              className={`analysis-input ${colorOverlay !== "none" ? `overlay-${colorOverlay}` : ""} ${isOvercrowdingSimActive ? "overcrowding-active" : ""}`} 
              placeholder="Paste a writing sample here for spelling pattern analysis..." 
              value={text} 
              onChange={(e) => setText(e.target.value)}
              style={{ 
                letterSpacing: letterSpacing === "wide" ? "0.15em" : "normal", 
                lineHeight: lineHeight,
                fontSize: `${fontSize}px`
              }}
            />

            <div className="detect-actions-row">
              <div style={{ display: 'flex', gap: '2rem' }}>
                <div className="medical-stat">
                  <small className="medical-label">Character Count</small>
                  <strong style={{ color: 'var(--lf-text-primary)', fontSize: '1.1rem' }}>{text.length}</strong>
                </div>
                <div className="medical-stat">
                  <small className="medical-label">Sample Status</small>
                  <span className={`badge ${text.length >= 20 ? 'badge-low' : text.length >= 3 ? 'badge-mod' : 'badge-high'}`}>
                    {text.length >= 20 ? '✓ VALID SAMPLE' : text.length >= 3 ? 'LIMITED SAMPLE' : 'TOO SHORT'}
                  </span>
                </div>
              </div>

              <button className="btn-gradient" onClick={handleAnalyze} disabled={loading || text.length < 3}>
                {loading ? "⚙️ ANALYZING PATTERNS..." : "📝 RUN SPELLING ANALYSIS"}
              </button>
            </div>
          </section>

          <div className="detect-analytics-grid">
            {/* Analytics Trends */}
            <section className="medical-card">
              <h3 style={{ marginBottom: '1.25rem', fontSize: '1.05rem', fontWeight: 700, color: 'var(--lf-text-primary)' }}>
                Session Diagnostics History
              </h3>
              {history.length > 0 ? (
                <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
                  {history.slice(0, 4).map((h, i) => (
                    <div key={i} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '0.85rem 1.15rem', background: 'var(--lf-bg-primary)', borderRadius: 'var(--lf-radius-md)', border: '1px solid var(--lf-border)' }}>
                      <div>
                        <strong style={{ display: 'block', fontSize: '0.85rem', color: 'var(--lf-text-primary)' }}>{h.date}</strong>
                        <small style={{ fontSize: '0.75rem', color: 'var(--lf-text-muted)' }}>{h.type}</small>
                      </div>
                      <span className={`badge ${h.score > 60 ? 'badge-high' : h.score > 35 ? 'badge-mod' : 'badge-low'}`}>
                        {h.score > 60 ? 'High' : h.score > 35 ? 'Moderate' : 'Low'} Indicators ({h.riskLevel})
                      </span>
                    </div>
                  ))}
                </div>
              ) : (
                <div style={{ textAlign: 'center', padding: '2.5rem', color: 'var(--lf-text-muted)', fontSize: '0.9rem' }}>
                  No historical diagnostic sessions logged yet.
                </div>
              )}
            </section>

            {/* Diagnostic Parameters */}
            <section className="medical-card">
              <h3 style={{ marginBottom: '1.25rem', fontSize: '1.05rem', fontWeight: 700, color: 'var(--lf-text-primary)' }}>
                Clinical Visual Overlays
              </h3>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <div>
                    <strong style={{ fontSize: '0.88rem', display: 'block' }}>Focus Ruler Overlay</strong>
                    <small style={{ color: 'var(--lf-text-muted)', fontSize: '0.75rem' }}>Highlights current line focus</small>
                  </div>
                  <button onClick={() => setIsFocusRulerActive(!isFocusRulerActive)} className={`btn-secondary ${isFocusRulerActive ? 'btn-primary' : ''}`} style={{ padding: '0.35rem 0.85rem', fontSize: '0.8rem' }}>
                    {isFocusRulerActive ? 'ACTIVE' : 'INACTIVE'}
                  </button>
                </div>

                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <div>
                    <strong style={{ fontSize: '0.88rem', display: 'block' }}>Visual Crowding Sim</strong>
                    <small style={{ color: 'var(--lf-text-muted)', fontSize: '0.75rem' }}>Simulate visual distortion</small>
                  </div>
                  <button onClick={() => setIsOvercrowdingSimActive(!isOvercrowdingSimActive)} className={`btn-secondary ${isOvercrowdingSimActive ? 'btn-primary' : ''}`} style={{ padding: '0.35rem 0.85rem', fontSize: '0.8rem' }}>
                    {isOvercrowdingSimActive ? 'ON' : 'OFF'}
                  </button>
                </div>

                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <div>
                    <strong style={{ fontSize: '0.88rem', display: 'block' }}>Clinical Color Tint</strong>
                    <small style={{ color: 'var(--lf-text-muted)', fontSize: '0.75rem' }}>Glare reduction filter</small>
                  </div>
                  <select value={colorOverlay} onChange={(e) => setColorOverlay(e.target.value)} style={{ padding: '0.4rem 0.75rem', borderRadius: 'var(--lf-radius-sm)', border: '1px solid var(--lf-border)', background: '#ffffff', color: 'var(--lf-text-primary)', fontSize: '0.85rem', fontWeight: 600 }}>
                    <option value="none">Default Slate</option>
                    <option value="yellow">Contrast Yellow</option>
                    <option value="blue">Calm Blue</option>
                    <option value="pink">High-Vis Pink</option>
                  </select>
                </div>
              </div>
            </section>
          </div>

          {result && !loading && (
            <div ref={resultsRef} style={{ marginTop: '2.5rem' }}>
              <ResultDisplay result={result} />
              <ReportGenerator result={result} user={user} />
            </div>
          )}
        </main>
      </div>
    </div>
  );
};

export default DetectPage;
