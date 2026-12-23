# Parent `Source` npm installation incident — December 23, 2026

During preparation of the mobile synchronization diagnostic, a PowerShell startup profile changed the effective working directory from `C:\Users\sjroy\Source\routeLogistics\routeLogisticsMobile` to its parent `C:\Users\sjroy\Source`. The first `npm install expo-clipboard@~8.0.8 --save` consequently ran in `Source`, outside the Route Logistics repository. npm reported 428 packages added, 61 removed, and 2 changed in that pre-existing shared `node_modules` tree.

File creation times and contents confirmed that this command created `Source\package.json`, `Source\package-lock.json`, and `Source\node_modules\expo-clipboard`. Those three incident-created paths were removed after verifying their exact targets. The pre-existing `Source\node_modules` directory was **not** deleted or recursively repaired. Its exact prior package inventory is unavailable, so any effect on other projects using those shared dependencies remains unverified. No actual dependency failure has been identified.

The intended installation was then performed with an explicit absolute `npm --prefix` path in `routeLogisticsMobile`. That project now declares `expo-clipboard@~8.0.8` in its own `package.json` and lockfile, and `npm ls expo-clipboard --depth=0` reports version 8.0.8 there.

For subsequent npm commands, explicitly set and print the working directory immediately before execution, and stop if it is not `routeLogisticsMobile`. Do not attempt speculative repairs to the shared parent `node_modules`; investigate it separately only if an actual dependency problem appears.
