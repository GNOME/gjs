# Checklist for updating vendored copy of Jasmine

- [ ] If updating to a new major version, check the upgrade guides in
      https://jasmine.github.io/pages/docs_home.html
- [ ] Find the release in https://github.com/jasmine/jasmine/releases
- [ ] Download the `jasmine-standalone` archive and extract `jasmine.js`,
      replacing `installed-tests/js/jasmine.js`
- [ ] Run the tests and check for new failures or new deprecation messages
- [ ] Check if there are any new events or statuses that need to be handled
      in TapReporter (`installed-tests/js/minijasmine.js`). See
      https://jasmine.github.io/api/edge/Reporter.html
