Feature: Scenarios of the automation service
  As a person who keeps agents in groups
  I want a scenario to hold the agents I choose, and its export to name them
  So that I can share a set of agents that work together

  Background:
    Given I am signed in to the automation service as its admin

  # The demo's own scenario (demo/huginn-demo.rb): a run against another service leaves it out (--tags "not @demo").
  @demo
  Scenario: The demo's scenario and its export
    Then the scenario "Webship Field Station" should hold the agents "Webship Tide Gauge", "Webship Tide Formatter" and "Webship High Tide Alert"
    And the export of the scenario "Webship Field Station" should name the agents "Webship Tide Gauge", "Webship Tide Formatter" and "Webship High Tide Alert"
    When I dry run the agent "Webship Tide Formatter" with its latest received event
    Then the dry run should create an event with "message" "Tide spring at 2.4 m"

  Scenario: A scenario made of new agents
    When I create a "Manual Event Agent" agent named "Shore Gauge" in the automation service
    And I create a "Event Formatting Agent" agent named "Shore Formatter" in the automation service from the source "Shore Gauge"
    And I create a scenario "Shore Survey" with the agents "Shore Gauge" and "Shore Formatter" in the automation service
    Then the scenario "Shore Survey" should hold the agents "Shore Gauge" and "Shore Formatter"
    And the export of the scenario "Shore Survey" should name the agents "Shore Gauge" and "Shore Formatter"
    And the automation service should make no outside requests
