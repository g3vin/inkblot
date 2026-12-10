# Going public

The checklist for opening the repository to everyone. Work through it in order.

## 1. Push to a new public repository

**Don't flip `g3vin/inkblot` from private to public.** Make a new, empty public
repository and push the current history to it.

GitHub keeps the commits behind every pull request (`refs/pull/*`). A force-push can't
change them, so the 21 pull requests in the private repository still hold commits with
an old email address and co-author lines. A new repository starts without them.

1. Create the new public repository on GitHub. Leave it empty, with no README, licence
   or `.gitignore`.
2. Push every branch and tag you want public:
   `git push <new-remote> main <other branches…> --tags`
3. Make it the default: set `origin` to the new repository, and update every link to
   the old one. These include the issue template config, `src/lib/promise.js`
   (`PROMISE_URL`) and the website's "Read the code" and "Source" links.
4. Archive the private repository, or delete it once nothing points to it.

Pull requests don't move with the history. Open the ones still in progress again in the
new repository.

## 2. Before anyone else can see it

- **Open Collective:** create `opencollective.com/inkblot` with a fiscal host. If the
  name you get differs, update `.github/FUNDING.yml`, PROMISE.md and the website's
  Support links.
- **Mailboxes:** make sure `conduct@`, `security@` and `trademarks@inkblotwriting.studio`
  receive mail.
- **Privacy policy:** fill in every `[OWNER: …]` item in PRIVACY.md, and have the
  children's section reviewed (COPPA, the UK Age Appropriate Design Code, GDPR
  Article 8).
- **Secrets:** scan the history once more for keys and tokens just before pushing.
