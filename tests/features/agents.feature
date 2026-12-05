Feature: Agents of the automation service
  As a person who lets agents watch and act for me
  I want to make agents, send them events, try them with a dry run, and pause or remove them
  So that each agent does what I mean before it runs on its own

  Background:
    Given I am signed in to the automation service as its admin

  Scenario: An event sent by hand reaches the agents that receive it
    When I create a "Manual Event Agent" agent named "Field Gauge" in the automation service
    And I create a "Event Formatting Agent" agent named "Field Formatter" in the automation service from the source "Field Gauge"
    Then the automation service should list the agent "Field Formatter"
    When I send this event from the agent "Field Gauge" in the automation service:
      """
      {"tide": "neap", "height": "1.1 m"}
      """
    Then the automation service should show an event from "Field Gauge" with "tide" "neap"
    When I dry run the agent "Field Formatter" with its latest received event
    Then the dry run should create an event with "agent" "ManualEventAgent"

  Scenario: An agent paused, then removed
    When I create a "Manual Event Agent" agent named "Night Gauge" in the automation service
    And I disable the agent "Night Gauge" in the automation service
    Then the agent "Night Gauge" should be disabled in the automation service
    When I enable the agent "Night Gauge" in the automation service
    Then the agent "Night Gauge" should not be disabled in the automation service
    When I delete the agent "Night Gauge" from the automation service
    Then the automation service should not list the agent "Night Gauge"
