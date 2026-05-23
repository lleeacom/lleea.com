// LLE.A Global Wallet Connector — shared across all pages
// Persists connection in localStorage
(function(){
const WALLET = '8FhmAD5wQG3N9gS1UZHWK5Ry79qR3GrE4szHyUCzEVrV';
const LS_KEY = 'lleea_wallet';

function isMobile() {
  return /Android|iPhone|iPad|iPod|Mobi|Mobile/i.test(navigator.userAgent);
}

function getProvider() {
  if (window.solana && window.solana.isPhantom) return window.solana;
  if (window.solflare && window.solflare.isSolflare) return window.solflare;
  if (window.phantom && window.phantom.solana) return window.phantom.solana;
  if (window.backpack) return window.backpack;
  if (window.solana) return window.solana;
  return null;
}

function base64ToBytes(b64) {
  return Uint8Array.from(atob(b64), c => c.charCodeAt(0));
}

// Check for existing connection on page load
function initWallet() {
  const saved = localStorage.getItem(LS_KEY);
  if (saved) {
    try {
      const data = JSON.parse(saved);
      if (data.address) {
        window.__LLE_WALLET = data.address;
        updateGlobalUI(data.address);
        return data.address;
      }
    } catch(e) {}
  }
  // Also try auto-detect from Phantom if already connected
  const provider = getProvider();
  if (provider && provider.publicKey) {
    const addr = provider.publicKey.toString();
    window.__LLE_WALLET = addr;
    localStorage.setItem(LS_KEY, JSON.stringify({address: addr, connected_at: Date.now()}));
    updateGlobalUI(addr);
    return addr;
  }
  // No wallet found — still init buttons with connect handler
  updateGlobalUI(null);
  return null;
}

async function connectWallet() {
  const provider = getProvider();
  if (!provider) {
    if (isMobile()) { window.location.href = 'https://phantom.app/ul/browse/https://lleea.com'; return null; }
    alert('Install Phantom → https://phantom.app');
    return null;
  }
  try {
    const resp = await provider.connect();
    let addr = null;
    if (resp && resp.publicKey) {
      addr = typeof resp.publicKey.toString === 'function' ? resp.publicKey.toString() : resp.publicKey;
    } else if (typeof resp === 'string') {
      addr = resp;
    }
    if (addr) {
      window.__LLE_WALLET = addr;
      localStorage.setItem(LS_KEY, JSON.stringify({address: addr, connected_at: Date.now()}));
      updateGlobalUI(addr);
      return {address: addr};
    }
    return null;
  } catch(e) {
    if (e.code === 4001) return {error: 'rejected'};
    return null;
  }
}

function disconnectWallet() {
  window.__LLE_WALLET = null;
  localStorage.removeItem(LS_KEY);
  const provider = getProvider();
  if (provider && provider.disconnect) provider.disconnect().catch(()=>{});
  updateGlobalUI(null);
}

function getConnectedWallet() {
  return window.__LLE_WALLET || null;
}

function updateGlobalUI(addr) {
  // Update all elements with class "wallet-btn-global"
  document.querySelectorAll('.wallet-btn-global').forEach(el => {
    if (addr) {
      el.innerHTML = '✅ ' + addr.slice(0,4) + '...' + addr.slice(-4);
      el.classList.add('connected');
      el.title = 'Click to disconnect';
      el.onclick = () => { if (confirm('Disconnect wallet?')) disconnectWallet(); };
    } else {
      el.innerHTML = 'Connect Wallet';
      el.classList.remove('connected');
      el.onclick = handleGlobalConnect;
    }
  });
}

async function handleGlobalConnect() {
  const result = await connectWallet();
  if (result && result.address) {
    updateGlobalUI(result.address);
  }
}

// Payment function — shared by all services
async function paySOL(amountSOL, memo) {
  const provider = getProvider();
  const wallet = getConnectedWallet();
  if (!provider || !wallet) return {error: 'not_connected'};

  try {
    if (!provider.publicKey) await provider.connect();
    const buildResp = await fetch('/api/tx/build', {
      method: 'POST',
      headers: {'Content-Type': 'application/json'},
      body: JSON.stringify({from: wallet, to: WALLET, amount: amountSOL})
    });
    const buildData = await buildResp.json();
    if (!buildData.success) throw new Error(buildData.error || 'Build failed');
    if (typeof solanaWeb3 === 'undefined') throw new Error('solanaWeb3 not loaded');

    const txBytes = base64ToBytes(buildData.tx_base64);
    const tx = solanaWeb3.Transaction.from(txBytes);
    const result = await provider.signAndSendTransaction(tx);
    const signature = result && result.signature ? result.signature :
                      typeof result === 'string' ? result : 'confirmed';
    return {success: true, signature};
  } catch(e) {
    if (e.code === 4001) return {error: 'rejected'};
    return {error: e.message || e.toString()};
  }
}

// Auto-init on load
document.addEventListener('DOMContentLoaded', initWallet);

// Expose globally
window.LLE = window.LLE || {};
window.LLE.wallet = { connectWallet, disconnectWallet, getConnectedWallet, paySOL, initWallet, updateGlobalUI, WALLET, getProvider };
})();
