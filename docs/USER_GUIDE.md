# Orbit Board User Guide

Orbit Board is a shared planning board for organizing work into boards, columns, and task cards. This guide covers the current app experience in both demo mode and signed-in Supabase mode.

## Getting started

Open the deployed app at [orbit-board-seven.vercel.app](https://orbit-board-seven.vercel.app), or use the local copy if someone has configured it for you.

### Demo mode

When Supabase is not configured in a development build, Orbit opens with a sample board. Changes are saved in that browser's local storage, so they stay in that browser but are not shared with other people. Clear the `orbit-board-v1` local-storage entry to restore the original sample board. The sample people, comments, and activity are illustrative.

### Create an account or sign in

Use the sign-in screen to create an account with your display name, email, and password, or sign in to an existing account. If email confirmation is enabled, open the confirmation message and follow its link before signing in. The screen includes a resend-confirmation option and password recovery. Follow the password-reset email link, then enter and confirm a new password.

After the first successful sign-in, create a workspace when prompted. A workspace is the shared area containing members, boards, and activity. The app creates an initial board with starter columns for a new workspace.

## Navigating the app

- **Workspace selector:** Shows the current workspace. The current implementation loads the first workspace available to your account.
- **Board selector:** Switch between active boards in that workspace. Board management controls let members create, rename, reorder, and select boards. Workspace owners can archive a board; at least one active board must remain.
- **Board view:** The main planning surface. Board is currently the only view mode.
- **Left navigation:** Open Inbox/activity, settings, help, or the navigation drawer. On narrow screens the drawer can be opened and closed with the top-left menu control.
- **Profile menu:** Open the account menu and choose the clearly labeled **Sign out** action to end your session.
- **Invite:** Workspace owners can create a shareable invitation link from the invite controls/settings.

## Working with tasks

Each card represents a task. A task can have a title, description, status (its column), priority, label and label color, due date, and assignee. Cards also show their comment count when available.

### Create and edit a task

Use the add-task control in a column, or press **N**, to open the task form. Enter the task details and save. Select a card to open its detail panel, where you can review or update task information, change its status, read or add comments, and view related activity. Use the delete action in the task controls to remove a task.

### Move tasks and manage columns

Drag a card to another column to change its status. Add a column from the board controls; columns can be renamed and reordered. A column can be removed only when it has no active tasks, so move or delete its tasks first.

### Search and filter

Use board search to find tasks by text. Filters can narrow the visible tasks by status, priority, label, assignee, or due date. Use the clear/reset control to remove filters and see all matching board tasks again.

## Collaboration

Comments and activity are shared with workspace members. The Inbox/Activity area shows recent board activity; opening a task also shows its comments and task-specific details. When multiple members are viewing a board, their presence can be shown, and updates to boards, tasks, columns, and activity refresh for other signed-in viewers.

### Invite someone

An owner creates an invitation for a specific email address and copies the resulting link to share it. Orbit does not send invitation emails automatically. The recipient should sign in or create an account with the invited email address, then open the link while signed in. Each link expires after seven days and can be accepted once. A different email address cannot use that invite.

## Settings and help

Settings shows account and workspace information, member management/invitation controls, and a **Compact cards** preference. Compact-card density is saved in the current browser. Help shows available usage guidance and keyboard shortcuts. The app currently has one board view and does not offer a theme selector.

## Keyboard shortcuts

| Shortcut | Action |
| --- | --- |
| `Ctrl+K` / `⌘K` (also `Ctrl+F` / `⌘F`) | Focus board search |
| `N` | Open the new-task form when focus is not in a text field or form control |
| `Escape` | Close an open dialog, panel, picker, or navigation drawer |

## Troubleshooting

- **I cannot sign in after registering:** Confirm your email using the link sent by the configured Supabase Auth email provider. You can request another confirmation message from the sign-in screen.
- **No confirmation email arrives:** Delivery is controlled by the app's Supabase Auth SMTP configuration and email provider. Check spam, verify the email address, and ask the workspace/app administrator to check the provider configuration and Supabase Auth logs.
- **An invite says it is invalid:** Check that you are signed in with the exact invited email and that the link has not expired or already been accepted. Ask an owner to create a new invite if needed.
- **My changes do not appear for teammates:** Check that you are signed in and viewing the same workspace and board. Demo-mode data is local to one browser and is not collaborative.
- **I cannot remove a column:** Move or delete its active tasks before removing it.

## Current feature limits

- Invite links are shared manually; email delivery is not built into the app.
- Archived boards are retained, but there is no screen to restore them.
- A column cannot be archived and may only be removed when empty.
- The app does not currently include a separate calendar, timeline, or alternate board view.
