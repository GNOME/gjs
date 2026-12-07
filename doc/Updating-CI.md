# Checklist for updating Fedora image in CI

- [ ] Change `test/extra/Dockerfile` to use the new Fedora release
- [ ] Push the branch to a fork
- [ ] Schedule a run of the pipeline to build CI images
- [ ] Check that the list of packages doesn't need to change
- [ ] Add a temporary commit switching all of the `/gnome/gjs/` images in `.gitlab-ci.yml` to the fork's container registry
- [ ] Push the temporary commit and ensure the regular pipeline passes
- [ ] Delete the temporary commit
- [ ] Update local development environment to use the same GNOME version as the new Fedora release
- [ ] Run clang-tidy and look for any new checks that need to be fixed or skipped
- [ ] Look for any new clang-tidy checks that need to be unskipped, or have their config changed
- [ ] Run clang-static-analyzer and look for any new findings that need to be addressed
- [ ] Run IWYU and fix any new issues
- [ ] Run IWYU again with the false positive list in `tools/process_iwyu.py` commented out and see if any false positives have been fixed
- [ ] File IWYU bugs for any new false positives
- [ ] Run IWYU again with any "IWYU pragma: keep" comments removed and see if any are unnecessary
