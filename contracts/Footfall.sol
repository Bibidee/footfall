// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {SafeERC20} from "@openzeppelin/contracts/token/ERC20/utils/SafeERC20.sol";
import {ReentrancyGuard} from "@openzeppelin/contracts/utils/ReentrancyGuard.sol";

/// @title Footfall
/// @notice Sponsor-funded, non-upgradeable activation grants. A funder fixes a cohort of
///         merchant wallets and a payment policy before any activity. The contract itself
///         records qualifying merchant invoices paid in a single fixed ERC-20 and releases
///         pre-funded tiers to a fixed beneficiary when enough enrolled merchants activate.
/// @dev    No owner, admin, oracle, proxy or upgrade path. See docs/POLICY_ENCODING.md.
///         This contract proves policy compliance only. It does not prove that a wallet is a
///         unique person or business, nor that demand is organic.
contract Footfall is ReentrancyGuard {
    using SafeERC20 for IERC20;

    // ---------------------------------------------------------------- types

    enum TierState {
        UNMET,
        EARNED,
        CLAIMED,
        REFUNDED
    }

    /// @notice Programme terms supplied by the funder (funder = msg.sender).
    struct Policy {
        address beneficiary;
        uint64 start; // inclusive
        uint64 end; // exclusive
        uint64 minGap; // seconds between a merchant's first and activating payment
        uint128 minAmount; // minimum invoice amount (token base units)
    }

    struct Tier {
        uint32 threshold; // activated merchants required
        uint128 amount; // reward (token base units)
    }

    /// @dev Exact struct hashed into the policy hash (see docs/POLICY_ENCODING.md).
    struct Terms {
        address funder;
        address beneficiary;
        uint64 start;
        uint64 end;
        uint64 minGap;
        uint128 minAmount;
        uint32 threshold1;
        uint128 amount1;
        uint32 threshold2;
        uint128 amount2;
    }

    struct Program {
        Terms terms;
        uint32 rosterSize;
        uint32 activatedCount;
        uint64 invoiceCount;
        TierState tier1;
        TierState tier2;
        bytes32 policyHash;
    }

    struct Invoice {
        address merchant;
        uint128 amount;
        uint64 createdAt;
        bool paid;
        bytes32 refHash;
        address payer;
        uint64 paidAt;
    }

    struct Merchant {
        bool enrolled;
        bool activated;
        uint64 firstPaidAt;
        uint64 activatedAt;
        uint64 firstInvoiceId;
        uint64 activationInvoiceId;
        uint32 paidCount;
    }

    // ---------------------------------------------------------------- storage

    /// @notice The single settlement token (QUSDC on QIE mainnet). Immutable.
    IERC20 public immutable TOKEN;

    uint256 public constant MIN_ROSTER = 3;
    uint256 public constant MAX_ROSTER = 50;

    uint256 public programCount;
    /// @notice Sum of all still-open obligations (unclaimed earned + unmet-unrefunded tiers).
    uint256 public totalOpenLiabilities;

    mapping(uint256 => Program) private _programs;
    mapping(uint256 => address[]) private _roster;
    mapping(uint256 => mapping(address => Merchant)) private _merchants;
    mapping(uint256 => mapping(uint64 => Invoice)) private _invoices;
    mapping(uint256 => uint256) public totalClaimed;
    mapping(uint256 => uint256) public totalRefunded;

    // ---------------------------------------------------------------- events

    event ProgramCreated(uint256 indexed programId, bytes32 policyHash);
    event InvoiceCreated(
        uint256 indexed programId,
        uint64 indexed invoiceId,
        address indexed merchant,
        uint256 amount,
        bytes32 refHash
    );
    event InvoicePaid(
        uint256 indexed programId,
        uint64 indexed invoiceId,
        address indexed merchant,
        address payer,
        uint256 amount
    );
    event MerchantActivated(
        uint256 indexed programId,
        address indexed merchant,
        uint64 firstInvoiceId,
        uint64 activationInvoiceId,
        uint32 activatedCount
    );
    event TierEarned(uint256 indexed programId, uint8 indexed tier, uint32 activatedCount);
    event Claimed(uint256 indexed programId, uint8 indexed tier, address indexed beneficiary, uint256 amount);
    event Refunded(uint256 indexed programId, uint8 indexed tier, address indexed funder, uint256 amount);

    // ---------------------------------------------------------------- errors

    error ZeroAddress();
    error FunderIsBeneficiary();
    error RosterSizeOutOfRange();
    error RosterEntryInvalid();
    error DuplicateRosterEntry();
    error InvalidWindow();
    error InvalidGap();
    error InvalidMinAmount();
    error InvalidTiers();
    error UnexpectedDepositReceived();
    error UnknownProgram();
    error WalletNotEnrolled();
    error ProgramNotActive();
    error AmountBelowMinimum();
    error InvoiceNotFound();
    error InvoiceAlreadyPaid();
    error PayerNotEligible();
    error UnexpectedAmountReceived();
    error InvalidTier();
    error TierNotEarned();
    error ProgramNotEnded();
    error TierNotUnmet();

    constructor(IERC20 token) {
        if (address(token) == address(0)) revert ZeroAddress();
        TOKEN = token;
    }

    // ---------------------------------------------------------------- funder

    /// @notice Create and fully fund a programme. Terms are immutable from this point.
    /// @param policy  beneficiary, window, repeat gap and minimum invoice amount
    /// @param roster  3..50 distinct, non-zero merchant wallets (excluding funder/beneficiary)
    /// @param tiers   two strictly increasing thresholds with positive rewards
    function createProgram(Policy calldata policy, address[] calldata roster, Tier[2] calldata tiers)
        external
        nonReentrant
        returns (uint256 programId)
    {
        if (policy.beneficiary == address(0)) revert ZeroAddress();
        if (policy.beneficiary == msg.sender) revert FunderIsBeneficiary();
        if (policy.end <= block.timestamp || policy.end <= policy.start) revert InvalidWindow();
        if (policy.minGap == 0 || policy.minGap >= policy.end - policy.start) revert InvalidGap();
        if (policy.minAmount == 0) revert InvalidMinAmount();

        uint256 n = roster.length;
        if (n < MIN_ROSTER || n > MAX_ROSTER) revert RosterSizeOutOfRange();
        if (tiers[0].threshold < 1 || tiers[0].threshold >= tiers[1].threshold || tiers[1].threshold > n) {
            revert InvalidTiers();
        }
        if (tiers[0].amount == 0 || tiers[1].amount == 0) revert InvalidTiers();

        unchecked {
            programId = ++programCount;
        }

        Program storage p = _programs[programId];
        p.terms = Terms({
            funder: msg.sender,
            beneficiary: policy.beneficiary,
            start: policy.start,
            end: policy.end,
            minGap: policy.minGap,
            minAmount: policy.minAmount,
            threshold1: tiers[0].threshold,
            amount1: tiers[0].amount,
            threshold2: tiers[1].threshold,
            amount2: tiers[1].amount
        });
        p.rosterSize = uint32(n);

        mapping(address => Merchant) storage ms = _merchants[programId];
        for (uint256 i = 0; i < n; i++) {
            address w = roster[i];
            if (w == address(0) || w == msg.sender || w == policy.beneficiary) revert RosterEntryInvalid();
            if (ms[w].enrolled) revert DuplicateRosterEntry();
            ms[w].enrolled = true;
            _roster[programId].push(w);
        }

        bytes32 policyHash = keccak256(abi.encode(block.chainid, address(this), programId, p.terms, roster));
        p.policyHash = policyHash;

        uint256 total = uint256(tiers[0].amount) + uint256(tiers[1].amount);
        totalOpenLiabilities += total;

        uint256 balBefore = TOKEN.balanceOf(address(this));
        TOKEN.safeTransferFrom(msg.sender, address(this), total);
        if (TOKEN.balanceOf(address(this)) - balBefore != total) revert UnexpectedDepositReceived();

        emit ProgramCreated(programId, policyHash);
    }

    // ---------------------------------------------------------------- merchant

    /// @notice An enrolled merchant creates an invoice addressed to itself.
    /// @param refHash optional opaque reference; must not contain personal data
    function createInvoice(uint256 programId, uint128 amount, bytes32 refHash)
        external
        nonReentrant
        returns (uint64 invoiceId)
    {
        Program storage p = _requireProgram(programId);
        if (!_merchants[programId][msg.sender].enrolled) revert WalletNotEnrolled();
        if (!_isActive(p)) revert ProgramNotActive();
        if (amount < p.terms.minAmount) revert AmountBelowMinimum();

        unchecked {
            invoiceId = ++p.invoiceCount;
        }
        _invoices[programId][invoiceId] = Invoice({
            merchant: msg.sender,
            amount: amount,
            createdAt: uint64(block.timestamp),
            paid: false,
            refHash: refHash,
            payer: address(0),
            paidAt: 0
        });

        emit InvoiceCreated(programId, invoiceId, msg.sender, amount, refHash);
    }

    // ---------------------------------------------------------------- customer

    /// @notice Pay an invoice in the settlement token. Requires prior token approval.
    function payInvoice(uint256 programId, uint64 invoiceId) external nonReentrant {
        Program storage p = _requireProgram(programId);
        if (!_isActive(p)) revert ProgramNotActive();

        Invoice storage inv = _invoices[programId][invoiceId];
        if (inv.merchant == address(0)) revert InvoiceNotFound();
        if (inv.paid) revert InvoiceAlreadyPaid();

        address payer = msg.sender;
        if (
            payer == inv.merchant || payer == p.terms.funder || payer == p.terms.beneficiary
                || _merchants[programId][payer].enrolled
        ) revert PayerNotEligible();

        // Effects first (state is rolled back if the transfer reverts).
        inv.paid = true;
        inv.payer = payer;
        inv.paidAt = uint64(block.timestamp);

        address merchantAddr = inv.merchant;
        uint256 amount = inv.amount;

        uint256 balBefore = TOKEN.balanceOf(merchantAddr);
        TOKEN.safeTransferFrom(payer, merchantAddr, amount);
        if (TOKEN.balanceOf(merchantAddr) - balBefore != amount) revert UnexpectedAmountReceived();

        emit InvoicePaid(programId, invoiceId, merchantAddr, payer, amount);

        _applyActivation(programId, p, merchantAddr, invoiceId);
    }

    function _applyActivation(uint256 programId, Program storage p, address merchantAddr, uint64 invoiceId) private {
        Merchant storage m = _merchants[programId][merchantAddr];
        unchecked {
            m.paidCount++;
        }

        if (m.firstPaidAt == 0) {
            m.firstPaidAt = uint64(block.timestamp);
            m.firstInvoiceId = invoiceId;
            return;
        }
        if (m.activated || block.timestamp < uint256(m.firstPaidAt) + p.terms.minGap) return;

        m.activated = true;
        m.activatedAt = uint64(block.timestamp);
        m.activationInvoiceId = invoiceId;
        uint32 count;
        unchecked {
            count = ++p.activatedCount;
        }
        emit MerchantActivated(programId, merchantAddr, m.firstInvoiceId, invoiceId, count);

        if (p.tier1 == TierState.UNMET && count >= p.terms.threshold1) {
            p.tier1 = TierState.EARNED;
            emit TierEarned(programId, 1, count);
        }
        if (p.tier2 == TierState.UNMET && count >= p.terms.threshold2) {
            p.tier2 = TierState.EARNED;
            emit TierEarned(programId, 2, count);
        }
    }

    // ---------------------------------------------------------------- settlement

    /// @notice Permissionless. Pays an EARNED tier to the fixed beneficiary.
    function claim(uint256 programId, uint8 tier) external nonReentrant {
        Program storage p = _requireProgram(programId);
        (TierState state, uint256 amount) = _tier(p, tier);
        if (state != TierState.EARNED) revert TierNotEarned();

        _setTier(p, tier, TierState.CLAIMED);
        totalClaimed[programId] += amount;
        totalOpenLiabilities -= amount;

        TOKEN.safeTransfer(p.terms.beneficiary, amount);
        emit Claimed(programId, tier, p.terms.beneficiary, amount);
    }

    /// @notice Permissionless. After the programme end, returns an UNMET tier to the funder.
    function refund(uint256 programId, uint8 tier) external nonReentrant {
        Program storage p = _requireProgram(programId);
        if (block.timestamp < p.terms.end) revert ProgramNotEnded();
        (TierState state, uint256 amount) = _tier(p, tier);
        if (state != TierState.UNMET) revert TierNotUnmet();

        _setTier(p, tier, TierState.REFUNDED);
        totalRefunded[programId] += amount;
        totalOpenLiabilities -= amount;

        TOKEN.safeTransfer(p.terms.funder, amount);
        emit Refunded(programId, tier, p.terms.funder, amount);
    }

    // ---------------------------------------------------------------- views

    function getProgram(uint256 programId) external view returns (Program memory) {
        _requireProgram(programId);
        return _programs[programId];
    }

    function getRoster(uint256 programId) external view returns (address[] memory) {
        _requireProgram(programId);
        return _roster[programId];
    }

    function isEnrolled(uint256 programId, address wallet) external view returns (bool) {
        return _merchants[programId][wallet].enrolled;
    }

    function getMerchant(uint256 programId, address wallet) external view returns (Merchant memory) {
        return _merchants[programId][wallet];
    }

    function getInvoice(uint256 programId, uint64 invoiceId) external view returns (Invoice memory) {
        return _invoices[programId][invoiceId];
    }

    function tierState(uint256 programId, uint8 tier) external view returns (TierState) {
        Program storage p = _requireProgram(programId);
        (TierState s,) = _tier(p, tier);
        return s;
    }

    function isActive(uint256 programId) external view returns (bool) {
        return _isActive(_requireProgram(programId));
    }

    /// @notice Escrow breakdown. earned = EARNED & unclaimed; locked = UNMET (refundable after end).
    function escrow(uint256 programId)
        external
        view
        returns (uint256 deposited, uint256 earned, uint256 locked, uint256 claimed, uint256 refunded, uint256 remaining)
    {
        Program storage p = _requireProgram(programId);
        deposited = uint256(p.terms.amount1) + uint256(p.terms.amount2);
        if (p.tier1 == TierState.EARNED) earned += p.terms.amount1;
        else if (p.tier1 == TierState.UNMET) locked += p.terms.amount1;
        if (p.tier2 == TierState.EARNED) earned += p.terms.amount2;
        else if (p.tier2 == TierState.UNMET) locked += p.terms.amount2;
        claimed = totalClaimed[programId];
        refunded = totalRefunded[programId];
        remaining = deposited - claimed - refunded;
    }

    // ---------------------------------------------------------------- internals

    function _requireProgram(uint256 programId) private view returns (Program storage p) {
        if (programId == 0 || programId > programCount) revert UnknownProgram();
        p = _programs[programId];
    }

    function _isActive(Program storage p) private view returns (bool) {
        return block.timestamp >= p.terms.start && block.timestamp < p.terms.end;
    }

    function _tier(Program storage p, uint8 tier) private view returns (TierState, uint256) {
        if (tier == 1) return (p.tier1, p.terms.amount1);
        if (tier == 2) return (p.tier2, p.terms.amount2);
        revert InvalidTier();
    }

    function _setTier(Program storage p, uint8 tier, TierState s) private {
        if (tier == 1) p.tier1 = s;
        else p.tier2 = s;
    }
}
