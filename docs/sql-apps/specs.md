App building time is too high. We need 5 mins app stuff. Please look into copilot logs and see what too a lot of time.

## SQL Apps home page.

This is the home page for sql apps.
Most of the current design stays as it is.
Build app is still the center of the focus. Please change the icon in the button for it.

## New App page.

I like the prompt page but it needs some work.
Make it look like this. I want people to see the options available to them.

![New app page](new-app-page.png)

## App building page.

1. Please fetch and configure all the pre-reqs during the the setup stage. (clis dab, azurefabric/local db container/ app template in the folder/ dab cli)
2. Only let agent define schema, dab and the app logic
3. While the app is bulding, let the user define the entra account for the azure or fabric and select the workspace for fabric and subscription for azure. Let's default to creating a new resource group for azure.
4. Also if the user doesn't select the agent keeps waiting until its done.
5. By default we show the accounts signed in vscode. If the user has only one account select that but let users add account.
6. By default if only one subscription or workspace is present in account we select that.
7. One configured, we quickly sign in the clis with the account, tenant (default if not seltected) and keep them ready to be used by agent.

## App page.

We should 2 cards.

### Local card

For local we show the link at the top,
The next line is ability to stop/start it. (start should mean both app and db container running)
The next line is azure sql db container for it. Clicking on it takes us to the app tree with the item expanded.
Then we have the folder path for the app if people want ot open it up.

### Cloud card

For the cloud we show the cloud link for the app
Next line is ability to stop/start it. Redeploy if it is behind the changes
The next line is azure db/fabric db behind it.
we should show a 3 dot icon and let users delete the deployment. (it deletes the apps and db online. obviously ask for confirmation)

once delete it the cloud card has only one deploy button in the center.
Deploy shoudl have 2 options if react + dab and single option for fabric.
Deploying start the building page where users can again configure and finish the deployment.

### schema seciton.

Beflow the cards we show schema table cards.

- no highlight means that both the cloud and local are the same.
- green means local is added and cloud is behind
- yellow means local is modified and cloud is behind.
- red means local has deleted and cloud is behind.

## App tree

Each app has a tree. This can be

- App root. Clicking on app root takes you the app page in sql-apps. Add a context menu and inline icon for the same.
    - folder. A user can open it up in a new vscode window. Add only a context menu for it.
    - local icon.
        - Inside local icon have app icon with an option to open app (inline + context)
        - Have a db icon (not container) which is local sql db container used.
    - cloud icon (use azure or fabric icon). if the cloud is outdated, we show that in the tree item and let users redeplou using context menu. That opens app page and show all the progress.
        - Have sql db icon. Pleae make sure we prefetch and save this identity of the sql server during app creation. I noticed that that it was taking a long time to fetch for fabric.
        - App icon. that tell us the state of the online. Let's us stop the app/ delete the app.
