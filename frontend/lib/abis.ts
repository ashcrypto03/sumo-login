export const SUMO_LOGIN_ABI = [
    {
        "type": "impl",
        "name": "SumoLoginImpl",
        "interface_name": "sumo_login::login::ISumoLogin"
    },
    {
        "type": "struct",
        "name": "core::integer::u256",
        "members": [
            {
                "name": "low",
                "type": "core::integer::u128"
            },
            {
                "name": "high",
                "type": "core::integer::u128"
            }
        ]
    },
    {
        "type": "interface",
        "name": "sumo_login::login::ISumoLogin",
        "items": [
            {
                "type": "function",
                "name": "deploy_account",
                "inputs": [
                    {
                        "name": "proof",
                        "type": "core::array::Array::<core::felt252>"
                    },
                    {
                        "name": "proof_system",
                        "type": "core::felt252"
                    },
                    {
                        "name": "eph_public_key0",
                        "type": "core::integer::u256"
                    },
                    {
                        "name": "eph_public_key1",
                        "type": "core::integer::u256"
                    },
                    {
                        "name": "payload_address_seed",
                        "type": "core::integer::u256"
                    },
                    {
                        "name": "max_epoch",
                        "type": "core::integer::u256"
                    },
                    {
                        "name": "iss_b64_F",
                        "type": "core::integer::u256"
                    },
                    {
                        "name": "iss_index_in_payload_mod_4",
                        "type": "core::integer::u256"
                    },
                    {
                        "name": "header_F",
                        "type": "core::integer::u256"
                    },
                    {
                        "name": "modulus_F",
                        "type": "core::integer::u256"
                    },
                    {
                        "name": "session_pubkey",
                        "type": "core::felt252"
                    },
                    {
                        "name": "session_expiry",
                        "type": "core::integer::u64"
                    },
                    {
                        "name": "address_seed",
                        "type": "core::integer::u256"
                    }
                ],
                "outputs": [
                    {
                        "type": "core::starknet::contract_address::ContractAddress"
                    }
                ],
                "state_mutability": "external"
            },
            {
                "type": "function",
                "name": "login_rotate_key",
                "inputs": [
                    {
                        "name": "proof",
                        "type": "core::array::Array::<core::felt252>"
                    },
                    {
                        "name": "proof_system",
                        "type": "core::felt252"
                    },
                    {
                        "name": "eph_public_key0",
                        "type": "core::integer::u256"
                    },
                    {
                        "name": "eph_public_key1",
                        "type": "core::integer::u256"
                    },
                    {
                        "name": "address_seed",
                        "type": "core::integer::u256"
                    },
                    {
                        "name": "max_epoch",
                        "type": "core::integer::u256"
                    },
                    {
                        "name": "iss_b64_F",
                        "type": "core::integer::u256"
                    },
                    {
                        "name": "iss_index_in_payload_mod_4",
                        "type": "core::integer::u256"
                    },
                    {
                        "name": "header_F",
                        "type": "core::integer::u256"
                    },
                    {
                        "name": "modulus_F",
                        "type": "core::integer::u256"
                    },
                    {
                        "name": "account_address",
                        "type": "core::starknet::contract_address::ContractAddress"
                    },
                    {
                        "name": "new_session_pubkey",
                        "type": "core::felt252"
                    },
                    {
                        "name": "new_session_expiry",
                        "type": "core::integer::u64"
                    }
                ],
                "outputs": [],
                "state_mutability": "external"
            },
            {
                "type": "function",
                "name": "get_udc_address",
                "inputs": [],
                "outputs": [
                    {
                        "type": "core::starknet::contract_address::ContractAddress"
                    }
                ],
                "state_mutability": "view"
            },
            {
                "type": "function",
                "name": "compute_address",
                "inputs": [
                    {
                        "name": "address_seed",
                        "type": "core::integer::u256"
                    }
                ],
                "outputs": [
                    {
                        "type": "core::starknet::contract_address::ContractAddress"
                    }
                ],
                "state_mutability": "view"
            },
            {
                "type": "function",
                "name": "get_expiry_cap",
                "inputs": [],
                "outputs": [
                    {
                        "type": "core::integer::u64"
                    }
                ],
                "state_mutability": "view"
            },
            {
                "type": "function",
                "name": "get_debt",
                "inputs": [
                    {
                        "name": "account_address",
                        "type": "core::starknet::contract_address::ContractAddress"
                    }
                ],
                "outputs": [
                    {
                        "type": "core::integer::u256"
                    }
                ],
                "state_mutability": "view"
            },
            {
                "type": "function",
                "name": "repay_on_behalf",
                "inputs": [
                    {
                        "name": "account_address",
                        "type": "core::starknet::contract_address::ContractAddress"
                    },
                    {
                        "name": "amount",
                        "type": "core::integer::u256"
                    }
                ],
                "outputs": [],
                "state_mutability": "external"
            }
        ]
    },
    {
        "type": "constructor",
        "name": "constructor",
        "inputs": [
            {
                "name": "verifier_address",
                "type": "core::starknet::contract_address::ContractAddress"
            },
            {
                "name": "noir_verifier_address",
                "type": "core::starknet::contract_address::ContractAddress"
            },
            {
                "name": "udc_address",
                "type": "core::starknet::contract_address::ContractAddress"
            },
            {
                "name": "account_class_hash",
                "type": "core::felt252"
            },
            {
                "name": "fee_token_address",
                "type": "core::starknet::contract_address::ContractAddress"
            },
            {
                "name": "expected_iss_b64_F",
                "type": "core::integer::u256"
            },
            {
                "name": "expected_iss_index_mod_4",
                "type": "core::integer::u256"
            },
            {
                "name": "expected_header_F",
                "type": "core::integer::u256"
            },
            {
                "name": "expected_modulus_F",
                "type": "core::integer::u256"
            },
            {
                "name": "expected_iss_b64_F_noir",
                "type": "core::integer::u256"
            },
            {
                "name": "expected_header_F_noir",
                "type": "core::integer::u256"
            },
            {
                "name": "expected_modulus_F_noir",
                "type": "core::integer::u256"
            },
            {
                "name": "expected_program_vkey",
                "type": "core::integer::u256"
            },
            {
                "name": "sponsor_address",
                "type": "core::starknet::contract_address::ContractAddress"
            },
            {
                "name": "deploy_cost",
                "type": "core::integer::u256"
            },
            {
                "name": "login_cost",
                "type": "core::integer::u256"
            },
            {
                "name": "expiry_cap",
                "type": "core::integer::u64"
            },
            {
                "name": "version",
                "type": "core::felt252"
            }
        ]
    },
    {
        "type": "event",
        "name": "sumo_login::login::SumoLogin::ContractVersion",
        "kind": "struct",
        "members": [
            {
                "name": "version",
                "type": "core::felt252",
                "kind": "data"
            }
        ]
    },
    {
        "type": "event",
        "name": "sumo_login::login::SumoLogin::AccountDeployed",
        "kind": "struct",
        "members": [
            {
                "name": "account",
                "type": "core::starknet::contract_address::ContractAddress",
                "kind": "data"
            },
            {
                "name": "session_pubkey",
                "type": "core::felt252",
                "kind": "data"
            },
            {
                "name": "session_expiry",
                "type": "core::integer::u64",
                "kind": "data"
            },
            {
                "name": "proof_hash",
                "type": "core::felt252",
                "kind": "data"
            }
        ]
    },
    {
        "type": "event",
        "name": "sumo_login::login::SumoLogin::KeyRotated",
        "kind": "struct",
        "members": [
            {
                "name": "account",
                "type": "core::starknet::contract_address::ContractAddress",
                "kind": "data"
            },
            {
                "name": "session_pubkey",
                "type": "core::felt252",
                "kind": "data"
            },
            {
                "name": "session_expiry",
                "type": "core::integer::u64",
                "kind": "data"
            },
            {
                "name": "proof_hash",
                "type": "core::felt252",
                "kind": "data"
            }
        ]
    },
    {
        "type": "event",
        "name": "sumo_login::login::SumoLogin::DebtIncreased",
        "kind": "struct",
        "members": [
            {
                "name": "account",
                "type": "core::starknet::contract_address::ContractAddress",
                "kind": "data"
            },
            {
                "name": "amount",
                "type": "core::integer::u256",
                "kind": "data"
            },
            {
                "name": "reason",
                "type": "core::felt252",
                "kind": "data"
            },
            {
                "name": "new_total",
                "type": "core::integer::u256",
                "kind": "data"
            }
        ]
    },
    {
        "type": "event",
        "name": "sumo_login::login::SumoLogin::DebtRepaid",
        "kind": "struct",
        "members": [
            {
                "name": "account",
                "type": "core::starknet::contract_address::ContractAddress",
                "kind": "data"
            },
            {
                "name": "payer",
                "type": "core::starknet::contract_address::ContractAddress",
                "kind": "data"
            },
            {
                "name": "amount",
                "type": "core::integer::u256",
                "kind": "data"
            },
            {
                "name": "new_total",
                "type": "core::integer::u256",
                "kind": "data"
            }
        ]
    },
    {
        "type": "event",
        "name": "sumo_login::login::SumoLogin::Event",
        "kind": "enum",
        "variants": [
            {
                "name": "ContractVersion",
                "type": "sumo_login::login::SumoLogin::ContractVersion",
                "kind": "nested"
            },
            {
                "name": "AccountDeployed",
                "type": "sumo_login::login::SumoLogin::AccountDeployed",
                "kind": "nested"
            },
            {
                "name": "KeyRotated",
                "type": "sumo_login::login::SumoLogin::KeyRotated",
                "kind": "nested"
            },
            {
                "name": "DebtIncreased",
                "type": "sumo_login::login::SumoLogin::DebtIncreased",
                "kind": "nested"
            },
            {
                "name": "DebtRepaid",
                "type": "sumo_login::login::SumoLogin::DebtRepaid",
                "kind": "nested"
            }
        ]
    }
] as const;

export const ERC20_ABI = [
    {
        "type": "struct",
        "name": "core::integer::u256",
        "members": [
            {
                "name": "low",
                "type": "core::integer::u128"
            },
            {
                "name": "high",
                "type": "core::integer::u128"
            }
        ]
    },
    {
        "type": "interface",
        "name": "sumo_login::interfaces::erc20::IERC20",
        "items": [
            {
                "type": "function",
                "name": "balance_of",
                "inputs": [
                    {
                        "name": "account",
                        "type": "core::starknet::contract_address::ContractAddress"
                    }
                ],
                "outputs": [
                    {
                        "type": "core::integer::u256"
                    }
                ],
                "state_mutability": "view"
            }
        ]
    }
] as const;

export const TAPPER_GAME_ABI = [
    {
        "type": "impl",
        "name": "TapperGameImpl",
        "interface_name": "sumo_login::game::ITapperGame"
    },
    {
        "type": "interface",
        "name": "sumo_login::game::ITapperGame",
        "items": [
            {
                "type": "function",
                "name": "tap",
                "inputs": [],
                "outputs": [],
                "state_mutability": "external"
            },
            {
                "type": "function",
                "name": "get_score",
                "inputs": [
                    {
                        "name": "player",
                        "type": "core::starknet::contract_address::ContractAddress"
                    }
                ],
                "outputs": [
                    {
                        "type": "core::integer::u64"
                    }
                ],
                "state_mutability": "view"
            },
            {
                "type": "function",
                "name": "get_streak",
                "inputs": [
                    {
                        "name": "player",
                        "type": "core::starknet::contract_address::ContractAddress"
                    }
                ],
                "outputs": [
                    {
                        "type": "core::integer::u64"
                    }
                ],
                "state_mutability": "view"
            },
            {
                "type": "function",
                "name": "get_last_block",
                "inputs": [
                    {
                        "name": "player",
                        "type": "core::starknet::contract_address::ContractAddress"
                    }
                ],
                "outputs": [
                    {
                        "type": "core::integer::u64"
                    }
                ],
                "state_mutability": "view"
            },
            {
                "type": "function",
                "name": "get_streak_window",
                "inputs": [],
                "outputs": [
                    {
                        "type": "core::integer::u64"
                    }
                ],
                "state_mutability": "view"
            }
        ]
    },
    {
        "type": "constructor",
        "name": "constructor",
        "inputs": [
            {
                "name": "streak_window",
                "type": "core::integer::u64"
            }
        ]
    },
    {
        "type": "event",
        "name": "sumo_login::game::TapperGame::Tapped",
        "kind": "struct",
        "members": [
            {
                "name": "account",
                "type": "core::starknet::contract_address::ContractAddress",
                "kind": "data"
            },
            {
                "name": "score",
                "type": "core::integer::u64",
                "kind": "data"
            },
            {
                "name": "streak",
                "type": "core::integer::u64",
                "kind": "data"
            },
            {
                "name": "block_number",
                "type": "core::integer::u64",
                "kind": "data"
            }
        ]
    },
    {
        "type": "event",
        "name": "sumo_login::game::TapperGame::Event",
        "kind": "enum",
        "variants": [
            {
                "name": "Tapped",
                "type": "sumo_login::game::TapperGame::Tapped",
                "kind": "nested"
            }
        ]
    }
] as const;

export const SUMO_ACCOUNT_ABI = [
    {
        "type": "impl",
        "name": "SumoAccountImpl",
        "interface_name": "sumo_login::interfaces::account::ISumoAccount"
    },
    {
        "type": "struct",
        "name": "core::array::Span::<core::felt252>",
        "members": [
            {
                "name": "snapshot",
                "type": "@core::array::Array::<core::felt252>"
            }
        ]
    },
    {
        "type": "struct",
        "name": "core::starknet::account::Call",
        "members": [
            {
                "name": "to",
                "type": "core::starknet::contract_address::ContractAddress"
            },
            {
                "name": "selector",
                "type": "core::felt252"
            },
            {
                "name": "calldata",
                "type": "core::array::Span::<core::felt252>"
            }
        ]
    },
    {
        "type": "struct",
        "name": "core::array::Span::<core::starknet::account::Call>",
        "members": [
            {
                "name": "snapshot",
                "type": "@core::array::Array::<core::starknet::account::Call>"
            }
        ]
    },
    {
        "type": "interface",
        "name": "sumo_login::interfaces::account::ISumoAccount",
        "items": [
            {
                "type": "function",
                "name": "__validate__",
                "inputs": [
                    {
                        "name": "calls",
                        "type": "core::array::Span::<core::starknet::account::Call>"
                    }
                ],
                "outputs": [
                    {
                        "type": "core::felt252"
                    }
                ],
                "state_mutability": "view"
            },
            {
                "type": "function",
                "name": "__execute__",
                "inputs": [
                    {
                        "name": "calls",
                        "type": "core::array::Span::<core::starknet::account::Call>"
                    }
                ],
                "outputs": [
                    {
                        "type": "core::array::Array::<core::array::Span::<core::felt252>>"
                    }
                ],
                "state_mutability": "external"
            },
            {
                "type": "function",
                "name": "__validate_deploy__",
                "inputs": [
                    {
                        "name": "login_contract_address",
                        "type": "core::starknet::contract_address::ContractAddress"
                    },
                    {
                        "name": "session_pubkey",
                        "type": "core::felt252"
                    },
                    {
                        "name": "session_expiry",
                        "type": "core::integer::u64"
                    },
                    {
                        "name": "fee_token_address",
                        "type": "core::starknet::contract_address::ContractAddress"
                    },
                    {
                        "name": "version",
                        "type": "core::felt252"
                    }
                ],
                "outputs": [
                    {
                        "type": "core::felt252"
                    }
                ],
                "state_mutability": "view"
            },
            {
                "type": "function",
                "name": "is_valid_signature",
                "inputs": [
                    {
                        "name": "msg_hash",
                        "type": "core::felt252"
                    },
                    {
                        "name": "signature",
                        "type": "core::array::Array::<core::felt252>"
                    }
                ],
                "outputs": [
                    {
                        "type": "core::felt252"
                    }
                ],
                "state_mutability": "view"
            },
            {
                "type": "function",
                "name": "rotate_key",
                "inputs": [
                    {
                        "name": "new_session_pubkey",
                        "type": "core::felt252"
                    },
                    {
                        "name": "new_session_expiry",
                        "type": "core::integer::u64"
                    }
                ],
                "outputs": [],
                "state_mutability": "external"
            },
            {
                "type": "function",
                "name": "repay_debt",
                "inputs": [
                    {
                        "name": "amount",
                        "type": "core::integer::u256"
                    }
                ],
                "outputs": [],
                "state_mutability": "external"
            },
            {
                "type": "function",
                "name": "get_active_key",
                "inputs": [],
                "outputs": [
                    {
                        "type": "core::felt252"
                    }
                ],
                "state_mutability": "view"
            },
            {
                "type": "function",
                "name": "get_key_expiry",
                "inputs": [],
                "outputs": [
                    {
                        "type": "core::integer::u64"
                    }
                ],
                "state_mutability": "view"
            },
            {
                "type": "function",
                "name": "get_login_contract",
                "inputs": [],
                "outputs": [
                    {
                        "type": "core::starknet::contract_address::ContractAddress"
                    }
                ],
                "state_mutability": "view"
            }
        ]
    },
    {
        "type": "constructor",
        "name": "constructor",
        "inputs": [
            {
                "name": "login_contract_address",
                "type": "core::starknet::contract_address::ContractAddress"
            },
            {
                "name": "session_pubkey",
                "type": "core::felt252"
            },
            {
                "name": "session_expiry",
                "type": "core::integer::u64"
            },
            {
                "name": "fee_token_address",
                "type": "core::starknet::contract_address::ContractAddress"
            },
            {
                "name": "version",
                "type": "core::felt252"
            }
        ]
    },
    {
        "type": "event",
        "name": "sumo_login::account::SumoAccount::KeyRotated",
        "kind": "struct",
        "members": [
            {
                "name": "account",
                "type": "core::starknet::contract_address::ContractAddress",
                "kind": "data"
            },
            {
                "name": "session_pubkey",
                "type": "core::felt252",
                "kind": "data"
            },
            {
                "name": "session_expiry",
                "type": "core::integer::u64",
                "kind": "data"
            }
        ]
    },
    {
        "type": "event",
        "name": "sumo_login::account::SumoAccount::DebtRepaid",
        "kind": "struct",
        "members": [
            {
                "name": "account",
                "type": "core::starknet::contract_address::ContractAddress",
                "kind": "data"
            },
            {
                "name": "amount",
                "type": "core::integer::u256",
                "kind": "data"
            }
        ]
    },
    {
        "type": "event",
        "name": "sumo_login::account::SumoAccount::Event",
        "kind": "enum",
        "variants": [
            {
                "name": "KeyRotated",
                "type": "sumo_login::account::SumoAccount::KeyRotated",
                "kind": "nested"
            },
            {
                "name": "DebtRepaid",
                "type": "sumo_login::account::SumoAccount::DebtRepaid",
                "kind": "nested"
            }
        ]
    }
] as const;
