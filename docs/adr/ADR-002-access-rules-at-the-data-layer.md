---
status: proposed
---

# Who sees what is enforced where data is read, and a Tablet is a set-up device

Decisions 23, 29 and 30 say that five roles use the product, that everyone but the Manager belongs to one Branch and sees only its cars and parts, that Mechanics, Storekeepers and Sales never see a price, and that Mechanics and Storekeepers sign in on a shared tablet with their name and a PIN. Issue 12 adds that hiding a price on screen does not count. This records how the code holds those rules, because every later issue builds on it. Proposed while building issue 12; merging that pull request accepts it.

**The rules live in the database client, not in screens.** Every screen and server action reads and writes through `forStaff()` in `lib/access.ts`, a client made for the signed-in person. It stacks three rules on top of the tenant guard (`lib/tenant.ts`, one Workshop never reaches another):

1. **Role.** Each table lists the roles that may read it and the roles that may write it. Anything else is refused.
2. **Branch.** In a Branch-scoped table, anyone who is not a Manager reaches only their own Branch's rows.
3. **Prices.** For a role without the `price.view` permission, every field whose name ends in `Satang` is removed from every answer, however deeply nested, and a query that filters, sorts or groups by one is refused. Money columns are always named `...Satang`, which is what makes the rule complete.

Hashes of PINs, passwords and Tablet secrets are removed from every answer for every role.

**A Tablet is a browser that someone with a login has set up for one Branch.** Setting it up stores a long random secret in a cookie and only its hash in the database. With that cookie the browser may list that Branch's Mechanics and Storekeepers by name and accept a PIN; without it the page shows no names. Revoking the Tablet from any computer ends that, and ends the sessions started on it.

**A PIN is four digits.** It is accepted on the fourth tap with no enter key. Five wrong PINs in a row lock that person out for five minutes; a new PIN from a Manager clears the lock.

**A session is checked on every request.** The role and Branch in use are today's, read again each time, so deactivating someone, moving them, closing a Branch or revoking a Tablet takes effect at once.

## Considered options

- **Check the role in each screen and query as usual.** Rejected: one forgotten check leaks a price, and issue 12 asks for a proof that cannot depend on every future screen remembering.
- **Postgres row-level security.** Not adopted now: it would enforce the Branch rule in the database itself, but not column-level price hiding, and the connection pooling used on the demo address makes per-request database roles awkward. It can be added under the same client later.
- **List the price columns by hand.** Rejected in favour of the naming rule: a list goes stale the first time someone adds a column and forgets it. A test fails if a column that looks like money is not named `...Satang`.
- **A Tablet with no setup: a public page listing staff by name.** Rejected: it would publish staff names to anyone with the address, and let anyone guess PINs from anywhere.
- **A longer PIN, or a password, for Mechanics.** Rejected: switching person on a shared tablet has to take a few seconds, with dirty hands. The lock and the set-up Tablet carry the security instead.
- **Trust the role stored in the session cookie until it expires.** Rejected: a cookie lasts weeks, and a deactivated Mechanic or a demoted Clerk must lose access at once.

## Consequences

- A new table does not compile until it is classified in both `lib/tenant.ts` and `lib/access.ts`, and `tests/access.test.ts` fails until a Branch-scoped table or a table with a price has its own case there. Visits, Parts Requisitions and the Parts List therefore arrive with their proofs.
- Someone who is not a Manager cannot read or write through a relation into a Branch-scoped table, because nested rows cannot be filtered. Such rows are queried directly. This costs some convenience in later screens.
- A deliberate read across Branches, such as a car's history showing every Branch's Visits (CONTEXT.md), is not done by loosening the guard. It is one named function that uses the Workshop-wide client and says why.
- Code that must copy a price where the person acting may not see it, such as recording a part's price when a Mechanic requests it, uses the Workshop-wide client for that one write and never returns the value.
- Each request costs one or two extra small queries for the session check.
- The guard reads which relation leads to which table from a property the database client does not document. A test pins it, and without it the guard refuses everything.
