export const yearStats = import.meta.glob('./year_*.svg', {
  import: 'ReactComponent',
});
export const githubYearStats = import.meta.glob(
  ['./github_*.svg', './github_*.en.svg'],
  { import: 'ReactComponent' }
);
