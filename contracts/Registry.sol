// SPDX-License-Identifier: UNLICENSED
pragma solidity 0.8.28;

import {ERC2771Context} from "@openzeppelin/contracts/metatx/ERC2771Context.sol";

/// @title Registry
/// @notice Identity and friendships of node-connect. A friendship needs a
///         request and an acceptance. Lists are not stored as arrays: clients
///         rebuild them from the events, so no function has unbounded cost.
///         Calls may come through the trusted forwarder (ERC-2771), so a user
///         can sign for free and a relayer pays the gas.
contract Registry is ERC2771Context {
    struct Profile {
        string name;
        bytes32 encryptionKey; // X25519 public key used to encrypt messages to this user
        uint64 registeredAt;
    }

    uint256 public constant MAX_NAME_LENGTH = 32;

    mapping(address => Profile) private _profiles;
    mapping(address => mapping(address => bool)) private _friends;
    mapping(address => mapping(address => bool)) private _requested; // from => to
    mapping(address => mapping(address => bool)) private _blocked; // blocker => blocked

    event Registered(address indexed user, string name, bytes32 encryptionKey);
    event ProfileUpdated(address indexed user, string name, bytes32 encryptionKey);
    event FriendRequested(address indexed from, address indexed to);
    event FriendAccepted(address indexed from, address indexed to);
    event FriendDeclined(address indexed from, address indexed to);
    event FriendRemoved(address indexed user, address indexed friend);
    event Blocked(address indexed blocker, address indexed blocked);
    event Unblocked(address indexed blocker, address indexed unblocked);

    error AlreadyRegistered();
    error NotRegistered(address user);
    error InvalidName();
    error InvalidEncryptionKey();
    error SelfAction();
    error AlreadyFriends();
    error AlreadyRequested();
    error NoRequest();
    error NotFriends();
    error BlockedByRecipient();
    error BlockedByYou();

    constructor(address forwarder) ERC2771Context(forwarder) {}

    modifier onlyRegistered(address user) {
        // slither-disable-next-line incorrect-equality
        if (_profiles[user].registeredAt == 0) revert NotRegistered(user);
        _;
    }

    /// @notice Creates the caller's profile.
    function register(string calldata name, bytes32 encryptionKey) external {
        if (_profiles[_msgSender()].registeredAt != 0) revert AlreadyRegistered();
        _checkProfile(name, encryptionKey);
        _profiles[_msgSender()] = Profile(name, encryptionKey, uint64(block.timestamp));
        emit Registered(_msgSender(), name, encryptionKey);
    }

    /// @notice Changes the caller's name and encryption key.
    function updateProfile(string calldata name, bytes32 encryptionKey)
        external
        onlyRegistered(_msgSender())
    {
        _checkProfile(name, encryptionKey);
        Profile storage profile = _profiles[_msgSender()];
        profile.name = name;
        profile.encryptionKey = encryptionKey;
        emit ProfileUpdated(_msgSender(), name, encryptionKey);
    }

    /// @notice Asks `to` to become a friend.
    function request(address to) external onlyRegistered(_msgSender()) onlyRegistered(to) {
        if (to == _msgSender()) revert SelfAction();
        if (_friends[_msgSender()][to]) revert AlreadyFriends();
        if (_blocked[to][_msgSender()]) revert BlockedByRecipient();
        if (_blocked[_msgSender()][to]) revert BlockedByYou();
        if (_requested[_msgSender()][to]) revert AlreadyRequested();
        _requested[_msgSender()][to] = true;
        emit FriendRequested(_msgSender(), to);
    }

    /// @notice Accepts the request `from` sent to the caller.
    function accept(address from) external {
        if (!_requested[from][_msgSender()]) revert NoRequest();
        if (_blocked[_msgSender()][from]) revert BlockedByYou();
        delete _requested[from][_msgSender()];
        // A request in the other direction is now redundant.
        delete _requested[_msgSender()][from];
        _friends[_msgSender()][from] = true;
        _friends[from][_msgSender()] = true;
        emit FriendAccepted(from, _msgSender());
    }

    /// @notice Declines the request `from` sent to the caller.
    function decline(address from) external {
        if (!_requested[from][_msgSender()]) revert NoRequest();
        delete _requested[from][_msgSender()];
        emit FriendDeclined(from, _msgSender());
    }

    /// @notice Ends a friendship, for both sides.
    function remove(address friend) external {
        if (!_friends[_msgSender()][friend]) revert NotFriends();
        delete _friends[_msgSender()][friend];
        delete _friends[friend][_msgSender()];
        emit FriendRemoved(_msgSender(), friend);
    }

    /// @notice Blocks `user`: ends any friendship and pending requests, and
    ///         stops new requests from them.
    function blockUser(address user) external onlyRegistered(_msgSender()) {
        if (user == _msgSender()) revert SelfAction();
        _blocked[_msgSender()][user] = true;
        delete _friends[_msgSender()][user];
        delete _friends[user][_msgSender()];
        delete _requested[_msgSender()][user];
        delete _requested[user][_msgSender()];
        emit Blocked(_msgSender(), user);
    }

    /// @notice Lifts a block.
    function unblockUser(address user) external {
        delete _blocked[_msgSender()][user];
        emit Unblocked(_msgSender(), user);
    }

    function isRegistered(address user) external view returns (bool) {
        return _profiles[user].registeredAt != 0;
    }

    function profileOf(address user) external view returns (Profile memory) {
        return _profiles[user];
    }

    function areFriends(address a, address b) external view returns (bool) {
        return _friends[a][b];
    }

    function hasRequested(address from, address to) external view returns (bool) {
        return _requested[from][to];
    }

    function isBlocked(address blocker, address user) external view returns (bool) {
        return _blocked[blocker][user];
    }

    function _checkProfile(string calldata name, bytes32 encryptionKey) private pure {
        uint256 length = bytes(name).length;
        if (length == 0 || length > MAX_NAME_LENGTH) revert InvalidName();
        if (encryptionKey == bytes32(0)) revert InvalidEncryptionKey();
    }
}
