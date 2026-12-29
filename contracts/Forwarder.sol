// SPDX-License-Identifier: UNLICENSED
pragma solidity 0.8.28;

import {ERC2771Forwarder} from "@openzeppelin/contracts/metatx/ERC2771Forwarder.sol";

/// @title Forwarder
/// @notice OpenZeppelin's meta-transaction forwarder: it checks the user's signature, nonce and
///         deadline, then calls the target with the user's address appended.
contract Forwarder is ERC2771Forwarder {
    constructor() ERC2771Forwarder("node-connect") {}
}
