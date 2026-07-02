import { Component } from "react";

export default class ErrorBoundary extends Component {
  constructor(props) {
    super(props);
    this.state = { error: null, errorInfo: null };
  }

  componentDidCatch(error, errorInfo) {
    console.error("[ErrorBoundary] Caught:", error);
    console.error("[ErrorBoundary] Component Stack:", errorInfo.componentStack);
    this.setState({ error, errorInfo });
  }

  render() {
    if (this.state.error) {
      if (this.props.fallback) return this.props.fallback;
      return (
        <div style={{ padding: "24px", margin: "16px", background: "#FEF2F2", border: "1px solid #FECACA", borderRadius: "12px", color: "#991B1B", fontFamily: "system-ui, sans-serif" }}>
          <h3 style={{ margin: "0 0 8px", fontSize: "16px" }}>Erreur inattendue</h3>
          <p style={{ margin: "0 0 12px", fontSize: "13px" }}>Un problème est survenu. Rafraîchissez la page.</p>
          <details style={{ fontSize: "12px", opacity: 0.7 }}>
            <summary>Détails techniques</summary>
            <pre style={{ whiteSpace: "pre-wrap", margin: "8px 0 0" }}>
              {this.state.error?.toString()}
              {"\n\n"}
              {this.state.errorInfo?.componentStack}
            </pre>
          </details>
          <button onClick={() => window.location.reload()} style={{ marginTop: "12px", padding: "8px 20px", background: "#DC2626", color: "#fff", border: "none", borderRadius: "8px", fontWeight: 600, cursor: "pointer", fontSize: "13px" }}>
            Rafraîchir la page
          </button>
        </div>
      );
    }
    return this.props.children;
  }
}
