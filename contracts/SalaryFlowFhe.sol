pragma solidity ^0.8.24;

import { FHE, euint32, externalEuint32 } from "@fhevm/solidity/lib/FHE.sol";
import { ZamaEthereumConfig } from "@fhevm/solidity/config/ZamaConfig.sol";

contract SalaryFlowFhe is ZamaEthereumConfig {
    
    // Define the structure for salary data
    struct SalaryData {
        string employeeId;              // Unique identifier for the employee
        euint32 encryptedSalary;        // Encrypted salary amount
        uint256 paymentInterval;        // Payment interval in seconds
        uint256 lastPaymentTime;        // Timestamp of the last payment
        address recipient;              // Address of the employee
        bool isActive;                  // Flag to indicate if the salary stream is active
    }
    
    // Mapping to store salary data by employee ID
    mapping(string => SalaryData) public salaryData;
    
    // Array to store all employee IDs
    string[] public employeeIds;
    
    // Events for salary creation and payment
    event SalaryStreamCreated(string indexed employeeId, address indexed recipient);
    event SalaryPaid(string indexed employeeId, uint256 amount);
    
    constructor() ZamaEthereumConfig() {
    }
    
    // Function to create a new salary stream
    function createSalaryStream(
        string calldata employeeId,
        externalEuint32 encryptedSalary,
        bytes calldata inputProof,
        uint256 paymentInterval,
        address recipient
    ) external {
        // Check if the employee ID already exists
        require(bytes(salaryData[employeeId].employeeId).length == 0, "Employee ID already exists");
        
        // Validate the encrypted input
        require(FHE.isInitialized(FHE.fromExternal(encryptedSalary, inputProof)), "Invalid encrypted input");
        
        // Create new salary data
        salaryData[employeeId] = SalaryData({
            employeeId: employeeId,
            encryptedSalary: FHE.fromExternal(encryptedSalary, inputProof),
            paymentInterval: paymentInterval,
            lastPaymentTime: block.timestamp,
            recipient: recipient,
            isActive: true
        });
        
        // Allow this contract to access the encrypted salary
        FHE.allowThis(salaryData[employeeId].encryptedSalary);
        
        // Make the encrypted salary publicly decryptable
        FHE.makePubliclyDecryptable(salaryData[employeeId].encryptedSalary);
        
        // Add the employee ID to the array
        employeeIds.push(employeeId);
        
        // Emit the event
        emit SalaryStreamCreated(employeeId, recipient);
    }
    
    // Function to pay salary to an employee
    function paySalary(string calldata employeeId) external {
        // Check if the employee ID exists
        require(bytes(salaryData[employeeId].employeeId).length > 0, "Employee ID does not exist");
        
        // Check if the salary stream is active
        require(salaryData[employeeId].isActive, "Salary stream is not active");
        
        // Check if the payment interval has passed
        require(block.timestamp >= salaryData[employeeId].lastPaymentTime + salaryData[employeeId].paymentInterval, "Payment interval has not passed");
        
        // Update the last payment time
        salaryData[employeeId].lastPaymentTime = block.timestamp;
        
        // Emit the event
        emit SalaryPaid(employeeId, block.timestamp);
    }
    
    // Function to get the encrypted salary for an employee
    function getEncryptedSalary(string calldata employeeId) external view returns (euint32) {
        // Check if the employee ID exists
        require(bytes(salaryData[employeeId].employeeId).length > 0, "Employee ID does not exist");
        
        // Return the encrypted salary
        return salaryData[employeeId].encryptedSalary;
    }
    
    // Function to get the salary data for an employee
    function getSalaryData(string calldata employeeId) external view returns (
        uint256 paymentInterval,
        uint256 lastPaymentTime,
        address recipient,
        bool isActive
    ) {
        // Check if the employee ID exists
        require(bytes(salaryData[employeeId].employeeId).length > 0, "Employee ID does not exist");
        
        // Return the salary data
        return (
            salaryData[employeeId].paymentInterval,
            salaryData[employeeId].lastPaymentTime,
            salaryData[employeeId].recipient,
            salaryData[employeeId].isActive
        );
    }
    
    // Function to get all employee IDs
    function getAllEmployeeIds() external view returns (string[] memory) {
        // Return the array of employee IDs
        return employeeIds;
    }
    
    // Function to check if the contract is available
    function isAvailable() public pure returns (bool) {
        // Always return true
        return true;
    }
}