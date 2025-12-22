import { ConnectButton } from '@rainbow-me/rainbowkit';
import '@rainbow-me/rainbowkit/styles.css';
import React, { useEffect, useState } from "react";
import { getContractReadOnly, getContractWithSigner } from "./components/useContract";
import "./App.css";
import { useAccount } from 'wagmi';
import { useFhevm, useEncrypt, useDecrypt } from '../fhevm-sdk/src';

interface SalaryData {
  id: number;
  name: string;
  salaryId: string;
  level: number;
  period: number;
  timestamp: number;
  creator: string;
  publicValue1: number;
  publicValue2: number;
  isVerified?: boolean;
  decryptedValue?: number;
  encryptedValueHandle?: string;
}

const App: React.FC = () => {
  const { address, isConnected } = useAccount();
  const [loading, setLoading] = useState(true);
  const [salaries, setSalaries] = useState<SalaryData[]>([]);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [creatingSalary, setCreatingSalary] = useState(false);
  const [transactionStatus, setTransactionStatus] = useState<{ visible: boolean; status: "pending" | "success" | "error"; message: string; }>({ 
    visible: false, 
    status: "pending" as const, 
    message: "" 
  });
  const [newSalaryData, setNewSalaryData] = useState({ name: "", salary: "", level: "" });
  const [selectedSalary, setSelectedSalary] = useState<SalaryData | null>(null);
  const [decryptedAmount, setDecryptedAmount] = useState<number | null>(null);
  const [isDecrypting, setIsDecrypting] = useState(false);
  const [contractAddress, setContractAddress] = useState("");
  const [fhevmInitializing, setFhevmInitializing] = useState(false);
  const [stats, setStats] = useState({ total: 0, verified: 0, totalAmount: 0 });

  const { status, initialize, isInitialized } = useFhevm();
  const { encrypt, isEncrypting} = useEncrypt();
  const { verifyDecryption, isDecrypting: fheIsDecrypting } = useDecrypt();

  useEffect(() => {
    const initFhevmAfterConnection = async () => {
      if (!isConnected) {
        return;
      }
      
      if (isInitialized) {
        return;
      }
      
      if (fhevmInitializing) {
        return;
      }
      
      try {
        setFhevmInitializing(true);
        await initialize();
      } catch (error) {
        console.error('Failed to initialize FHEVM:', error);
        setTransactionStatus({ 
          visible: true, 
          status: "error", 
          message: "FHEVM initialization failed." 
        });
        setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
      } finally {
        setFhevmInitializing(false);
      }
    };

    initFhevmAfterConnection();
  }, [isConnected, isInitialized, initialize, fhevmInitializing]);

  useEffect(() => {
    const loadDataAndContract = async () => {
      try {
        await loadData();
        if (isConnected) {
          const contract = await getContractReadOnly();
          if (contract) setContractAddress(await contract.getAddress());
        }
      } catch (error) {
        console.error('Failed to load data:', error);
      } finally {
        setLoading(false);
      }
    };

    loadDataAndContract();
  }, [isConnected]);

  const loadData = async () => {
    setIsRefreshing(true);
    try {
      const contract = await getContractReadOnly();
      if (!contract) {
        console.warn('No contract available');
        setSalaries([]);
        return;
      }
      
      const businessIds = await contract.getAllBusinessIds();
      const salariesList: SalaryData[] = [];
      let totalVerified = 0;
      let totalAmount = 0;
      
      for (const businessId of businessIds) {
        try {
          const businessData = await contract.getBusinessData(businessId);
          const salaryData: SalaryData = {
            id: parseInt(businessId.replace('salary-', '')) || Date.now(),
            name: businessData.name,
            salaryId: businessId,
            level: Number(businessData.publicValue1) || 0,
            period: Number(businessData.publicValue2) || 0,
            timestamp: Number(businessData.timestamp),
            creator: businessData.creator,
            publicValue1: Number(businessData.publicValue1) || 0,
            publicValue2: Number(businessData.publicValue2) || 0,
            isVerified: businessData.isVerified,
            decryptedValue: Number(businessData.decryptedValue) || 0
          };
          
          salariesList.push(salaryData);
          
          if (businessData.isVerified) {
            totalVerified++;
            totalAmount += Number(businessData.decryptedValue) || 0;
          }
        } catch (e) {
          console.error('Error loading business data:', e);
        }
      }
      
      setSalaries(salariesList);
      setStats({
        total: salariesList.length,
        verified: totalVerified,
        totalAmount: totalAmount
      });
    } catch (e) {
      console.error('Failed to load data from blockchain:', e);
      setTransactionStatus({ 
        visible: true, 
        status: "error", 
        message: "Failed to load data from blockchain" 
      });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
      setSalaries([]);
    } finally { 
      setIsRefreshing(false); 
    }
  };

  const handleCreateClick = () => {
    if (!isConnected) {
      setTransactionStatus({ 
        visible: true, 
        status: "error", 
        message: "Please connect your wallet" 
      });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
      return;
    }
    
    if (!isInitialized || fhevmInitializing) {
      setTransactionStatus({ 
        visible: true, 
        status: "error", 
        message: "Please wait for FHEVM initialization" 
      });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
      return;
    }
    
    setShowCreateModal(true);
  };

  const createSalary = async () => {
    if (!isConnected || !address) { 
      setTransactionStatus({ visible: true, status: "error", message: "Please connect wallet first" });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
      return; 
    }
    
    if (!isInitialized) {
      setTransactionStatus({ 
        visible: true, 
        status: "error", 
        message: "FHEVM not initialized." 
      });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
      return;
    }
    
    setCreatingSalary(true);
    setTransactionStatus({ visible: true, status: "pending", message: "Creating salary with FHE..." });
    
    try {
      const contract = await getContractWithSigner();
      if (!contract) throw new Error("Failed to get contract");
      
      const salaryValue = parseInt(newSalaryData.salary) || 0;
      const businessId = `salary-${Date.now()}`;
      
      const encryptedResult = await encrypt(contractAddress, address, salaryValue);
      
      const tx = await contract.createBusinessData(
        businessId,
        newSalaryData.name,
        encryptedResult.encryptedData,
        encryptedResult.proof,
        parseInt(newSalaryData.level) || 0,
        0,
        "Salary Payment"
      );
      
      setTransactionStatus({ visible: true, status: "pending", message: "Waiting for transaction..." });
      await tx.wait();
      
      setTransactionStatus({ visible: true, status: "success", message: "Salary created!" });
      setTimeout(() => {
        setTransactionStatus({ visible: false, status: "pending", message: "" });
      }, 2000);
      
      await loadData();
      setShowCreateModal(false);
      setNewSalaryData({ name: "", salary: "", level: "" });
    } catch (e: any) {
      const errorMessage = e.message?.includes("user rejected transaction") 
        ? "Transaction rejected" 
        : "Submission failed: " + (e.message || "Unknown error");
      setTransactionStatus({ visible: true, status: "error", message: errorMessage });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
    } finally { 
      setCreatingSalary(false); 
    }
  };

  const handleDecryptClick = async (salaryId: string) => {
    if (!isConnected) {
      setTransactionStatus({ 
        visible: true, 
        status: "error", 
        message: "Please connect your wallet" 
      });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
      return null;
    }
    
    if (!isInitialized) {
      setTransactionStatus({ 
        visible: true, 
        status: "error", 
        message: "FHEVM not initialized." 
      });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
      return null;
    }
    
    return await decryptData(salaryId);
  };

  const decryptData = async (businessId: string): Promise<number | null> => {
    if (!isConnected || !address) { 
      setTransactionStatus({ visible: true, status: "error", message: "Please connect wallet" });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
      return null; 
    }
    
    setIsDecrypting(true);
    try {
      const contractRead = await getContractReadOnly();
      if (!contractRead) return null;
      
      const businessData = await contractRead.getBusinessData(businessId);
      if (businessData.isVerified) {
        const storedValue = Number(businessData.decryptedValue) || 0;
        
        setTransactionStatus({ 
          visible: true, 
          status: "success", 
          message: "Data already verified" 
        });
        setTimeout(() => {
          setTransactionStatus({ visible: false, status: "pending", message: "" });
        }, 2000);
        
        return storedValue;
      }
      
      const contractWrite = await getContractWithSigner();
      if (!contractWrite) return null;
      
      const encryptedValueHandle = await contractRead.getEncryptedValue(businessId);
      
      const result = await verifyDecryption(
        [encryptedValueHandle],
        contractAddress,
        (abiEncodedClearValues: string, decryptionProof: string) => 
          contractWrite.verifyDecryption(businessId, abiEncodedClearValues, decryptionProof)
      );
      
      setTransactionStatus({ visible: true, status: "pending", message: "Verifying decryption..." });
      
      const clearValue = result.decryptionResult.clearValues[encryptedValueHandle];
      
      await loadData();
      
      setTransactionStatus({ visible: true, status: "success", message: "Data decrypted!" });
      setTimeout(() => {
        setTransactionStatus({ visible: false, status: "pending", message: "" });
      }, 2000);
      
      return Number(clearValue);
      
    } catch (e: any) { 
      if (e.message?.includes("Data already verified")) {
        setTransactionStatus({ 
          visible: true, 
          status: "success", 
          message: "Data is already verified" 
        });
        setTimeout(() => {
          setTransactionStatus({ visible: false, status: "pending", message: "" });
        }, 2000);
        
        await loadData();
        return null;
      }
      
      setTransactionStatus({ 
        visible: true, 
        status: "error", 
        message: "Decryption failed: " + (e.message || "Unknown error") 
      });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
      return null; 
    } finally { 
      setIsDecrypting(false); 
    }
  };

  const handleCallIsAvailable = async () => {
    if (!isConnected) {
      setTransactionStatus({ 
        visible: true, 
        status: "error", 
        message: "Please connect wallet" 
      });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
      return;
    }
    
    try {
      const contract = await getContractReadOnly();
      if (!contract) throw new Error("No contract");
      
      const result = await contract.isAvailable();
      
      setTransactionStatus({ 
        visible: true, 
        status: "success", 
        message: "isAvailable called successfully: " + result 
      });
      setTimeout(() => {
        setTransactionStatus({ visible: false, status: "pending", message: "" });
      }, 2000);
    } catch (e: any) {
      setTransactionStatus({ 
        visible: true, 
        status: "error", 
        message: "Call failed: " + (e.message || "Unknown error") 
      });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
    }
  };

  const renderStats = () => {
    return (
      <div className="stats-container">
        <div className="stat-card neon-purple">
          <div className="stat-icon">👥</div>
          <div className="stat-content">
            <div className="stat-value">{stats.total}</div>
            <div className="stat-label">Total Salaries</div>
          </div>
        </div>
        
        <div className="stat-card neon-blue">
          <div className="stat-icon">✅</div>
          <div className="stat-content">
            <div className="stat-value">{stats.verified}</div>
            <div className="stat-label">Verified</div>
          </div>
        </div>
        
        <div className="stat-card neon-pink">
          <div className="stat-icon">💰</div>
          <div className="stat-content">
            <div className="stat-value">${stats.totalAmount}</div>
            <div className="stat-label">Total Amount</div>
          </div>
        </div>
      </div>
    );
  };

  const renderChart = () => {
    const levels = [1, 2, 3, 4, 5];
    const data = levels.map(level => {
      const count = salaries.filter(s => s.publicValue1 === level).length;
      return { level, count };
    });
    
    const maxCount = Math.max(...data.map(d => d.count), 1);
    
    return (
      <div className="chart-container">
        <h3>Salary Distribution by Level</h3>
        <div className="chart-bars">
          {data.map((item, index) => (
            <div key={index} className="chart-bar-item">
              <div className="bar-label">L{item.level}</div>
              <div className="bar-wrapper">
                <div 
                  className="bar-fill"
                  style={{ height: `${(item.count / maxCount) * 100}%` }}
                >
                  <span className="bar-value">{item.count}</span>
                </div>
              </div>
            </div>
          ))}
        </div>
      </div>
    );
  };

  const renderFHEProcess = () => {
    return (
      <div className="fhe-process">
        <div className="process-step">
          <div className="step-number">1</div>
          <div className="step-content">
            <h4>Encrypt Salary</h4>
            <p>Salary encrypted with FHE 🔐</p>
          </div>
        </div>
        <div className="process-arrow">→</div>
        <div className="process-step">
          <div className="step-number">2</div>
          <div className="step-content">
            <h4>Store On-chain</h4>
            <p>Encrypted data stored on blockchain</p>
          </div>
        </div>
        <div className="process-arrow">→</div>
        <div className="process-step">
          <div className="step-number">3</div>
          <div className="step-content">
            <h4>Verify Decryption</h4>
            <p>Verify with FHE.checkSignatures</p>
          </div>
        </div>
      </div>
    );
  };

  if (loading) return (
    <div className="loading-screen">
      <div className="fhe-spinner"></div>
      <p>Loading SalaryFlow...</p>
    </div>
  );

  return (
    <div className="app-container">
      <div className="nav-sidebar">
        <div className="logo">
          <div className="logo-icon">💸</div>
          <h1>SalaryFlow</h1>
        </div>
        
        <nav className="nav-menu">
          <a href="#" className="nav-item active">
            <span className="nav-icon">📊</span>
            <span className="nav-text">Dashboard</span>
          </a>
          <a href="#" className="nav-item">
            <span className="nav-icon">👨‍💼</span>
            <span className="nav-text">Employees</span>
          </a>
          <a href="#" className="nav-item">
            <span className="nav-icon">🔐</span>
            <span className="nav-text">Encryption</span>
          </a>
          <a href="#" className="nav-item">
            <span className="nav-icon">📄</span>
            <span className="nav-text">Reports</span>
          </a>
          <a href="#" className="nav-item">
            <span className="nav-icon">⚙️</span>
            <span className="nav-text">Settings</span>
          </a>
        </nav>
        
        <div className="nav-footer">
          <div className="fhe-status">
            <div className={`status-indicator ${isInitialized ? 'active' : 'inactive'}`}></div>
            <span>FHE: {isInitialized ? 'Active' : 'Inactive'}</span>
          </div>
        </div>
      </div>
      
      <div className="main-content">
        <header className="app-header">
          <div className="header-title">
            <h2>Confidential Salary Dashboard</h2>
            <p>FHE-encrypted salary payments</p>
          </div>
          
          <div className="header-actions">
            <button 
              onClick={handleCallIsAvailable}
              className="action-btn neon-blue"
            >
              Check Availability
            </button>
            <button 
              onClick={handleCreateClick} 
              className={`create-btn ${!isConnected || !isInitialized ? 'disabled' : ''}`}
              title={!isConnected ? "Connect wallet" : !isInitialized ? "FHEVM initializing" : ""}
            >
              + New Salary
            </button>
            <div className="wallet-connect-wrapper">
              <ConnectButton accountStatus="address" chainStatus="icon" showBalance={false}/>
            </div>
          </div>
        </header>
        
        {transactionStatus.visible && (
          <div className="transaction-modal">
            <div className="transaction-content">
              <div className={`transaction-icon ${transactionStatus.status}`}>
                {transactionStatus.status === "pending" && <div className="fhe-spinner"></div>}
                {transactionStatus.status === "success" && <div className="success-icon">✓</div>}
                {transactionStatus.status === "error" && <div className="error-icon">✗</div>}
              </div>
              <div className="transaction-message">{transactionStatus.message}</div>
            </div>
          </div>
        )}
        
        <div className="content-area">
          <div className="dashboard-grid">
            {renderStats()}
            
            <div className="dashboard-card metal-bg">
              <h3>FHE Encryption Process</h3>
              {renderFHEProcess()}
            </div>
            
            <div className="dashboard-card metal-bg">
              {renderChart()}
            </div>
            
            <div className="dashboard-card metal-bg full-width">
              <div className="card-header">
                <h3>Salary Records</h3>
                <div className="header-actions">
                  <button 
                    onClick={loadData} 
                    className="refresh-btn" 
                    disabled={isRefreshing}
                  >
                    {isRefreshing ? "Refreshing..." : "🔄 Refresh"}
                  </button>
                </div>
              </div>
              
              {!isConnected && (
                <div className="connect-notice">
                  <div className="notice-icon">🔐</div>
                  <div className="notice-text">
                    Connect wallet to encrypt/decrypt salaries
                  </div>
                </div>
              )}
              
              <div className="records-list">
                {salaries.length === 0 ? (
                  <div className="empty-state">
                    <div className="empty-icon">📄</div>
                    <p>No salary records found</p>
                    <button 
                      className={`create-btn ${!isConnected || !isInitialized ? 'disabled' : ''}`}
                      onClick={handleCreateClick}
                      title={!isConnected ? "Connect wallet" : !isInitialized ? "FHEVM initializing" : ""}
                    >
                      Create First Salary
                    </button>
                  </div>
                ) : salaries.map((salary, index) => (
                  <div 
                    className={`record-item ${selectedSalary?.id === salary.id ? "selected" : ""} ${salary.isVerified ? "verified" : ""}`} 
                    key={index}
                    onClick={() => setSelectedSalary(salary)}
                  >
                    <div className="record-header">
                      <div className="record-name">{salary.name}</div>
                      <div className={`record-status ${salary.isVerified ? "verified" : "encrypted"}`}>
                        {salary.isVerified ? "✅ Verified" : "🔐 Encrypted"}
                      </div>
                    </div>
                    <div className="record-details">
                      <div className="detail-item">
                        <span className="detail-label">Level:</span>
                        <span className="detail-value">{salary.level}</span>
                      </div>
                      <div className="detail-item">
                        <span className="detail-label">Date:</span>
                        <span className="detail-value">{new Date(salary.timestamp * 1000).toLocaleDateString()}</span>
                      </div>
                      <div className="detail-item">
                        <span className="detail-label">Creator:</span>
                        <span className="detail-value">{salary.creator.substring(0, 6)}...{salary.creator.substring(38)}</span>
                      </div>
                    </div>
                    {salary.isVerified && salary.decryptedValue && (
                      <div className="record-salary">
                        Salary: ${salary.decryptedValue}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      </div>
      
      {showCreateModal && (
        <ModalCreateSalary 
          onSubmit={createSalary} 
          onClose={() => setShowCreateModal(false)} 
          creating={creatingSalary} 
          salaryData={newSalaryData} 
          setSalaryData={setNewSalaryData}
          isEncrypting={isEncrypting}
        />
      )}
      
      {selectedSalary && (
        <SalaryDetailModal 
          salary={selectedSalary} 
          onClose={() => { 
            setSelectedSalary(null); 
            setDecryptedAmount(null); 
          }} 
          decryptedAmount={decryptedAmount} 
          isDecrypting={isDecrypting || fheIsDecrypting} 
          decryptData={() => handleDecryptClick(selectedSalary.salaryId)}
          isConnected={isConnected}
          isFhevmInitialized={isInitialized && !fhevmInitializing}
        />
      )}
    </div>
  );
};

const ModalCreateSalary: React.FC<{
  onSubmit: () => void; 
  onClose: () => void; 
  creating: boolean;
  salaryData: any;
  setSalaryData: (data: any) => void;
  isEncrypting: boolean;
}> = ({ onSubmit, onClose, creating, salaryData, setSalaryData, isEncrypting }) => {
  const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const { name, value } = e.target;
    if (name === 'salary') {
      const intValue = value.replace(/[^\d]/g, '');
      setSalaryData({ ...salaryData, [name]: intValue });
    } else {
      setSalaryData({ ...salaryData, [name]: value });
    }
  };

  return (
    <div className="modal-overlay">
      <div className="create-salary-modal">
        <div className="modal-header">
          <h2>New Salary Record</h2>
          <button onClick={onClose} className="close-modal">&times;</button>
        </div>
        
        <div className="modal-body">
          <div className="fhe-notice">
            <div className="notice-icon">🔐</div>
            <div className="notice-content">
              <strong>FHE Encryption</strong>
              <p>Salary amount encrypted with Zama FHE (Integer only)</p>
            </div>
          </div>
          
          <div className="form-group">
            <label>Employee Name *</label>
            <input 
              type="text" 
              name="name" 
              value={salaryData.name} 
              onChange={handleChange} 
              placeholder="Enter employee name..." 
              className="metal-input"
            />
          </div>
          
          <div className="form-group">
            <label>Salary Amount (Integer) *</label>
            <input 
              type="number" 
              name="salary" 
              value={salaryData.salary} 
              onChange={handleChange} 
              placeholder="Enter salary amount..." 
              step="1"
              min="0"
              className="metal-input"
            />
            <div className="input-hint">FHE Encrypted Integer</div>
          </div>
          
          <div className="form-group">
            <label>Employee Level (1-10) *</label>
            <input 
              type="number" 
              min="1" 
              max="10" 
              name="level" 
              value={salaryData.level} 
              onChange={handleChange} 
              placeholder="Enter level..." 
              className="metal-input"
            />
            <div className="input-hint">Public Data</div>
          </div>
        </div>
        
        <div className="modal-footer">
          <button onClick={onClose} className="cancel-btn">Cancel</button>
          <button 
            onClick={onSubmit} 
            disabled={creating || isEncrypting || !salaryData.name || !salaryData.salary || !salaryData.level} 
            className="submit-btn neon-blue"
          >
            {creating || isEncrypting ? "Encrypting..." : "Create Record"}
          </button>
        </div>
      </div>
    </div>
  );
};

const SalaryDetailModal: React.FC<{
  salary: SalaryData;
  onClose: () => void;
  decryptedAmount: number | null;
  isDecrypting: boolean;
  decryptData: () => Promise<number | null>;
  isConnected: boolean;
  isFhevmInitialized: boolean;
}> = ({ salary, onClose, decryptedAmount, isDecrypting, decryptData, isConnected, isFhevmInitialized }) => {
  const [localDecrypted, setLocalDecrypted] = useState<number | null>(null);

  const handleDecrypt = async () => {
    if (!isConnected) {
      return;
    }
    
    if (!isFhevmInitialized) {
      return;
    }
    
    const decrypted = await decryptData();
    if (decrypted !== null) {
      setLocalDecrypted(decrypted);
    }
  };

  return (
    <div className="modal-overlay">
      <div className="salary-detail-modal">
        <div className="modal-header">
          <h2>Salary Details</h2>
          <button onClick={onClose} className="close-modal">&times;</button>
        </div>
        
        <div className="modal-body">
          <div className="salary-info">
            <div className="info-row">
              <span>Employee:</span>
              <strong>{salary.name}</strong>
            </div>
            <div className="info-row">
              <span>Creator:</span>
              <strong>{salary.creator.substring(0, 6)}...{salary.creator.substring(38)}</strong>
            </div>
            <div className="info-row">
              <span>Date:</span>
              <strong>{new Date(salary.timestamp * 1000).toLocaleDateString()}</strong>
            </div>
            <div className="info-row">
              <span>Level:</span>
              <strong>{salary.level}/10</strong>
            </div>
          </div>
          
          <div className="data-section">
            <h3>Salary Data</h3>
            
            <div className="data-display">
              <div className="data-label">Encrypted Amount:</div>
              <div className="data-value">
                {salary.isVerified && salary.decryptedValue ? 
                  `$${salary.decryptedValue} (On-chain Verified)` : 
                  localDecrypted !== null ? 
                  `$${localDecrypted} (Locally Decrypted)` : 
                  "🔐 FHE Encrypted"
                }
              </div>
              
              {!isConnected ? (
                <button 
                  className="decrypt-btn disabled metal-btn"
                  title="Connect wallet to decrypt"
                >
                  🔐 Connect to Decrypt
                </button>
              ) : !isFhevmInitialized ? (
                <button 
                  className="decrypt-btn disabled metal-btn"
                  title="FHEVM initializing"
                >
                  ⏳ Initializing...
                </button>
              ) : (
                <button 
                  className={`decrypt-btn metal-btn ${(salary.isVerified || localDecrypted !== null) ? 'decrypted' : ''}`}
                  onClick={handleDecrypt} 
                  disabled={isDecrypting}
                >
                  {isDecrypting ? (
                    "🔓 Verifying..."
                  ) : salary.isVerified ? (
                    "✅ Verified"
                  ) : localDecrypted !== null ? (
                    "🔄 Re-verify"
                  ) : (
                    "🔓 Verify Decryption"
                  )}
                </button>
              )}
            </div>
            
            <div className="fhe-explanation">
              <div className="explanation-icon">ℹ️</div>
              <div className="explanation-content">
                <p>Salary amount encrypted with FHE. Click "Verify Decryption" to perform offline decryption and on-chain verification using FHE.checkSignatures.</p>
              </div>
            </div>
          </div>
          
          {(salary.isVerified || localDecrypted !== null) && (
            <div className="verified-section">
              <h3>Decrypted Information</h3>
              <div className="verified-data">
                <div className="data-item">
                  <span>Salary Amount:</span>
                  <strong>
                    ${salary.isVerified ? salary.decryptedValue : localDecrypted}
                  </strong>
                  <span className={`data-tag ${salary.isVerified ? 'verified' : 'local'}`}>
                    {salary.isVerified ? 'On-chain Verified' : 'Local Decryption'}
                  </span>
                </div>
                <div className="data-item">
                  <span>Employee Level:</span>
                  <strong>{salary.level}/10</strong>
                  <span className="data-tag public">Public Data</span>
                </div>
              </div>
            </div>
          )}
        </div>
        
        <div className="modal-footer">
          <button onClick={onClose} className="cancel-btn">Close</button>
          {!salary.isVerified && isConnected && isFhevmInitialized && (
            <button 
              onClick={handleDecrypt} 
              disabled={isDecrypting}
              className="verify-btn neon-blue"
            >
              {isDecrypting ? "Verifying..." : "Verify on-chain"}
            </button>
          )}
        </div>
      </div>
    </div>
  );
};

export default App;