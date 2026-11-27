# Policy hash encoding

`policyHash` identifies a programme's immutable terms. The stored terms are authoritative; the hash
is only an identifier that anyone can recompute.

```
policyHash = keccak256(abi.encode(
    uint256 chainId,            // block.chainid
    address footfallContract,   // address(this)
    uint256 programId,
    Terms   terms,              // static struct, encoded as a tuple (below)
    address[] orderedRoster     // in the exact order supplied to createProgram
))

Terms = (
    address funder,
    address beneficiary,
    uint64  start,        // inclusive
    uint64  end,          // exclusive
    uint64  minGap,       // seconds
    uint128 minAmount,    // token base units (QUSDC: 6 decimals)
    uint32  threshold1,
    uint128 amount1,
    uint32  threshold2,
    uint128 amount2
)
```

The settlement token is fixed per deployment (`Footfall.TOKEN`, immutable) and is therefore bound
by `footfallContract`. `test/Footfall.test.ts` ("policy hash matches the published encoding")
recomputes the hash off-chain from this description.

Tier numbers in `claim`/`refund`/`tierState` are 1 and 2.
