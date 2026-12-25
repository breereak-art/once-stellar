#![no_std]
use soroban_sdk::{
    contract, contracterror, contractimpl, contracttype, token, Address, BytesN, Env,
};

#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct Receipt {
    pub recipient: Address,
    pub asset: Address,
    pub amount: i128,
    pub ledger: u32,
}

#[contracterror]
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
#[repr(u32)]
pub enum Error {
    Conflict = 1,
    Invalid = 2,
}

#[contract]
pub struct Once;

#[contractimpl]
impl Once {
    pub fn receipt(env: Env, payer: Address, reference: BytesN<32>) -> Option<Receipt> {
        env.storage().persistent().get(&(payer, reference))
    }

    pub fn pay(
        env: Env,
        payer: Address,
        reference: BytesN<32>,
        recipient: Address,
        asset: Address,
        amount: i128,
    ) -> Result<Receipt, Error> {
        payer.require_auth();
        if amount <= 0 || payer == recipient {
            return Err(Error::Invalid);
        }
        let key = (payer.clone(), reference);
        let store = env.storage().persistent();
        if let Some(old) = store.get::<_, Receipt>(&key) {
            if old.recipient != recipient || old.asset != asset || old.amount != amount {
                return Err(Error::Conflict);
            }
            return Ok(old);
        }
        let receipt = Receipt {
            recipient,
            asset,
            amount,
            ledger: env.ledger().sequence(),
        };
        // A failed token call rolls back the receipt in the same invocation.
        store.set(&key, &receipt);
        token::Client::new(&env, &receipt.asset).transfer(&payer, &receipt.recipient, &amount);
        Ok(receipt)
    }
}
#[cfg(test)]
mod test;
