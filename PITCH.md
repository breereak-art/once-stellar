# ONCE Payroll Rescue · Bree

A payroll worker goes down. Its journal and transaction hash are gone. The original CSV still lists salary and bonus for the same person at the same amount. Which payment settled?

ONCE checks the payer and exact business reference on one Stellar contract. The salary receipt matches the recipient, token and amount. The bonus has no visible receipt, so it needs review. Change the salary amount and ONCE flags a conflict.

Recovery signs nothing and submits nothing. Check the recipient balance before and after. In a separate recorded testnet run, ten attempts produced two successful calls and only one transfer.

The promise is at most one settlement per payer and exact reference within that deployment. Direct transfers and other deployments are outside that guarantee.
