# Privacy in TraitTide

TraitTide runs the simulation in your browser or in a local Node.js process. The application has no account system, analytics, advertising, or crash reporting. It does not upload imported files, simulation results, or saved worlds to KeelMatrix.

## What stays in the browser

Closing a tab stops the simulation. The following records can remain in the browser profile after you close it.

| Feature | What the browser keeps | Storage |
| --- | --- | --- |
| My Worlds | Up to eight worlds, including the simulation state, world name, named creatures and families, bookmarks and selection. Importing a world saves a copy. | IndexedDB database `traittide-personal-worlds-v1` |
| Challenge shelf | Up to 12 saved challenges, attempts and results, including titles, descriptions, starting worlds and actions. Opening an imported challenge for review does not save it to the shelf. | IndexedDB database `traittide-rescue-v1` |
| Experiment notebook | Up to eight recent saved runs, including settings, interventions and measurements. Completed batch runs are saved automatically. | Local storage key `traittide.runs.v1` |
| Paired study | The current study report, including imported reports and completed conditions from a partial study. Updates are saved automatically. | Local storage key `traittide.study.v1` |

Storage belongs to the [origin](https://developer.mozilla.org/en-US/docs/Web/Security/Same-origin_policy) you opened. Changing the host, port or protocol gives you a different library. For example, a world saved on localhost will not appear on a hosted copy. Different paths on the same origin share storage. Other apps served from that origin and people using the same browser profile may be able to read these records.

## Keep, share or remove data

- **Keep a copy.** Export important worlds and results before changing browsers or clearing site data. Storage limits, private browsing and browser cleanup can prevent a save or remove it later.
- **Share a file.** Review names, descriptions and other text you entered. An exported world includes its journal and a full checkpoint. A challenge can include the starting habitat and a record of your decisions. Use a fresh example with fictional names for a public report.
- **Delete individual records.** Use My Worlds, Manage saved records on the challenge shelf, or the experiment notebook.
- **Clear only TraitTide data.** Close other tabs running TraitTide and wait for any active work to finish. Use your browser’s developer tools to remove the specific keys and databases above, then reload. To remove just the paired study, delete only `traittide.study.v1`.
- **Clear everything for the site.** Clearing site data in browser settings can also remove records belonging to other apps on the same origin. Downloads and files written by the command-line tools remain on disk until you delete them separately.

## What crosses the network

Opening a hosted copy requests the page, scripts, worker code and other assets from its host. The host receives request information such as your IP address. If you use a GitHub Pages deployment, [GitHub logs visitors’ IP addresses for security](https://docs.github.com/en/pages/getting-started-with-github-pages/what-is-github-pages). Running the app locally avoids contacting that host. Installing dependencies can still contact package registries.

For a suspected disclosure of private data, follow the [security reporting instructions](SECURITY.md). Please leave the affected file out of public discussions.
