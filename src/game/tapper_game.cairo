use starknet::{ContractAddress, get_block_number, get_caller_address};
use core::panic_with_felt252;

#[starknet::interface]
pub trait ITapperGame<TContractState> {
    fn tap(ref self: TContractState);
    fn get_score(self: @TContractState, player: ContractAddress) -> u64;
    fn get_streak(self: @TContractState, player: ContractAddress) -> u64;
    fn get_last_block(self: @TContractState, player: ContractAddress) -> u64;
    fn get_streak_window(self: @TContractState) -> u64;
}

#[starknet::contract]
pub mod TapperGame {
    use super::{ContractAddress, ITapperGame, get_block_number, get_caller_address, panic_with_felt252};
    use starknet::storage::{
        Map,
        StorageMapReadAccess,
        StorageMapWriteAccess,
        StoragePointerReadAccess,
        StoragePointerWriteAccess,
    };

    #[storage]
    struct Storage {
        streak_window: u64,
        score: Map<ContractAddress, u64>,
        streak: Map<ContractAddress, u64>,
        last_block: Map<ContractAddress, u64>,
    }

    #[event]
    #[derive(Drop, PartialEq, starknet::Event)]
    pub enum Event {
        Tapped: Tapped,
    }

    #[derive(Drop, PartialEq, starknet::Event)]
    pub struct Tapped {
        pub account: ContractAddress,
        pub score: u64,
        pub streak: u64,
        pub block_number: u64,
    }

    #[constructor]
    fn constructor(ref self: ContractState, streak_window: u64) {
        self.streak_window.write(streak_window);
    }

    #[abi(embed_v0)]
    impl TapperGameImpl of ITapperGame<ContractState> {
        fn tap(ref self: ContractState) {
            let caller = get_caller_address();
            let now = get_block_number();
            let last = self.last_block.read(caller);

            if last != 0 && now == last {
                panic_with_felt252('TapCooldown');
            }

            let streak_window = self.streak_window.read();
            let prev_streak = self.streak.read(caller);
            let next_streak = if last != 0 && now <= last + streak_window {
                prev_streak + 1
            } else {
                1
            };

            let prev_score = self.score.read(caller);
            let next_score = prev_score + 1;

            self.score.write(caller, next_score);
            self.streak.write(caller, next_streak);
            self.last_block.write(caller, now);

            self.emit(Event::Tapped(Tapped {
                account: caller,
                score: next_score,
                streak: next_streak,
                block_number: now,
            }));
        }

        fn get_score(self: @ContractState, player: ContractAddress) -> u64 {
            self.score.read(player)
        }

        fn get_streak(self: @ContractState, player: ContractAddress) -> u64 {
            self.streak.read(player)
        }

        fn get_last_block(self: @ContractState, player: ContractAddress) -> u64 {
            self.last_block.read(player)
        }

        fn get_streak_window(self: @ContractState) -> u64 {
            self.streak_window.read()
        }
    }
}
