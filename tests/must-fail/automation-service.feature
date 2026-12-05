@must-fail
Feature: Assertions that must fail on the demo service
  Each scenario asserts something that is not true of the demo service: its last step must fail with the message its
  description announces, and a hint. tests/check-must-fail.js runs them; what a scenario makes is removed at its end.

  Scenario: No cookie before signing in
    Fails with: The automation service has set no cookie.
    Then the automation service's session cookie should be safe for its scheme

  Scenario: A user that is there already
    Fails with: The automation service already has a user "admin"
    Given the automation service has a user "admin"

  Scenario: A user the scenario did not make
    Fails with: The scenario has made no user "nobody-here", so its password is not known.
    Given I am signed in to the automation service as "nobody-here"

  Scenario: Signing out when nobody is signed in
    Fails with: There is no Logout on this page of the automation service: nobody is signed in.
    Given I am on "/users/sign_in"
    When I sign out of the automation service

  Scenario: Still signed in
    Fails with: The automation service still lets the browser in
    Given I am signed in to the automation service as its admin
    Then I should be signed out of the automation service

  Scenario: The admin deactivating itself
    Fails with: The user "admin" has no Deactivate
    Given I am signed in to the automation service as its admin
    When I deactivate the user "admin" in the automation service

  Scenario: An active user is not refused
    Fails with: The automation service signed "tide-reader" in.
    Given the automation service has a user "tide-reader"
    Then the automation service should refuse to sign in "tide-reader"

  Scenario: An agent type the service does not have
    Fails with: The automation service has no agent type "Telescope Agent".
    Given I am signed in to the automation service as its admin
    When I create a "Telescope Agent" agent named "Star Gauge" in the automation service

  Scenario: A source that is not there
    Fails with: The automation service offers no source "Nowhere Gauge" for this agent.
    Given I am signed in to the automation service as its admin
    When I create a "Event Formatting Agent" agent named "Star Formatter" in the automation service from the source "Nowhere Gauge"

  Scenario: An agent that is not listed
    Fails with: The automation service does not list the agent "Star Gauge"
    Given I am signed in to the automation service as its admin
    Then the automation service should list the agent "Star Gauge"

  Scenario: Enabling an agent that is working
    Fails with: The agent "Webship Tide Gauge" offers no "Enable agent": it is enabled already.
    Given I am signed in to the automation service as its admin
    When I enable the agent "Webship Tide Gauge" in the automation service

  Scenario: A working agent said to be disabled
    Fails with: The agent "Webship Tide Gauge" is not disabled
    Given I am signed in to the automation service as its admin
    Then the agent "Webship Tide Gauge" should be disabled in the automation service

  Scenario: Deleting an agent that is not there
    Fails with: The automation service has no agent "Star Gauge" for the user signed in.
    Given I am signed in to the automation service as its admin
    When I delete the agent "Star Gauge" from the automation service

  Scenario: An event sent from an agent that takes none by hand
    Fails with: The agent "Webship Tide Formatter" has no form to send an event by hand.
    Given I am signed in to the automation service as its admin
    When I send this event from the agent "Webship Tide Formatter" in the automation service:
      """
      {"tide": "neap"}
      """

  Scenario: An event the agent did not make
    Fails with: The automation service shows no event from "Webship Tide Gauge" with "tide" "neap"
    Given I am signed in to the automation service as its admin
    Then the automation service should show an event from "Webship Tide Gauge" with "tide" "neap"

  Scenario: A dry run with no event received
    Fails with: The agent "Star Gauge" has received no event to dry run with.
    Given I am signed in to the automation service as its admin
    When I create a "Event Formatting Agent" agent named "Star Gauge" in the automation service
    And I dry run the agent "Star Gauge" with its latest received event

  Scenario: A dry run that makes another event
    Fails with: The dry run of "Webship Tide Formatter" created 1 event(s), none with "message" "Tide neap"
    Given I am signed in to the automation service as its admin
    When I dry run the agent "Webship Tide Formatter" with its latest received event
    Then the dry run should create an event with "message" "Tide neap"

  Scenario: A scenario with an agent that is not there
    Fails with: The automation service offers no agent "Star Gauge" for a scenario.
    Given I am signed in to the automation service as its admin
    When I create a scenario "Star Survey" with the agent "Star Gauge" in the automation service

  Scenario: A scenario said to hold another agent
    Fails with: The scenario "Webship Field Station" holds "Webship High Tide Alert", "Webship Tide Formatter", "Webship Tide Gauge", not "Webship Tide Gauge"
    Given I am signed in to the automation service as its admin
    Then the scenario "Webship Field Station" should hold the agent "Webship Tide Gauge"

  Scenario: An export said to name another agent
    Fails with: The export of the scenario "Webship Field Station" names "Webship High Tide Alert", "Webship Tide Formatter", "Webship Tide Gauge", not "Webship Tide Gauge"
    Given I am signed in to the automation service as its admin
    Then the export of the scenario "Webship Field Station" should name the agent "Webship Tide Gauge"

  Scenario: A user that is not there
    Fails with: The automation service lists no user "nobody-here"
    Given I am signed in to the automation service as its admin
    Then the automation service should list the user "nobody-here"

  @wrong-password
  Scenario: The admin with a wrong password
    Fails with: The automation service did not sign "admin" in
    Given I am signed in to the automation service as its admin

  @unreachable
  Scenario: A service that does not answer
    Fails with: The automation service did not answer at http://127.0.0.1:9
    Given the automation service has a user "night-watch"
