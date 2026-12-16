# Reply Costs

Keeps a list of your agents' replies with the tokens, cache use and cost of each one, and shows
today's total at the bottom of the sidebar. Press the row for the list.

- Every number is one Amble already shows under the reply, as the provider reported it. The plugin
  has no price tables and never estimates.
- A reply whose provider reports no cost shows no cost. The total says how many replies it covers.
- Totals add the reported per-reply figures, which are rounded to $0.001 (or $0.01 from $1).
- Some providers report what a reply would cost on their API even when you use a subscription.
- Counting starts when the plugin is enabled. The list stays in the plugin's data folder on the
  computer running the agents, newest 5,000 replies. No network requests.
