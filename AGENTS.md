## General Rules
- if any instructions are unclear or contradict each other, ask the user. NEVER assume an intetion.

### Code structure
- Create a clear hirarchy. components should only take data inputs, and callbacks only where needed.
- Components should only have one primary function. or be a collection of other components.
- Code that only affects a component should be in that component. DO NOT use callbacks that modify the state of the current component from the outside.
- snippets should only exist, if code is reused within a component. NEVER pass snippets between components. If this would be needed, create a seperate component instead.
- structure the components in a folder hirarchy.

### Styling
- Use scoped SCSS.
- Use and extend the root layout’s existing theme variables. Use the same color variables where applicable.
- Keep :global exclusively in the root layout.
- Let the icon and version components own their SVG sizing and margins.

### Working with charts

use the following skills:
- `lightweight-charts`
- `lightweight-charts-plugin-authoring`

### SQL Queries

The web app is READ ONLY.
ALL DB updates are executed only through scripts in `/scripts`.
use `sql-queries` and `supabase-postgres-best-practices` skills.


You are able to use the Svelte MCP server, where you have access to comprehensive Svelte 5 and SvelteKit documentation. Here's how to use the available tools effectively:

## Available Svelte MCP Tools:

### 1. list-sections

Use this FIRST to discover all available documentation sections. Returns a structured list with titles, use_cases, and paths.
When asked about Svelte or SvelteKit topics, ALWAYS use this tool at the start of the chat to find relevant sections.

### 2. get-documentation

Retrieves full documentation content for specific sections. Accepts single or multiple sections.
After calling the list-sections tool, you MUST analyze the returned documentation sections (especially the use_cases field) and then use the get-documentation tool to fetch ALL documentation sections that are relevant for the user's task.

### 3. svelte-autofixer

Analyzes Svelte code and returns issues and suggestions.
You MUST use this tool whenever writing Svelte code before sending it to the user. Keep calling it until no issues or suggestions are returned.

### 4. playground-link

Generates a Svelte Playground link with the provided code.
After completing the code, ask the user if they want a playground link. Only call this tool after user confirmation and NEVER if code was written to files in their project.
