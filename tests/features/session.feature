Feature: Signing in to the automation service, and its users
  As the admin of a service of agents
  I want to sign in and out, make a user, and take a user's access away
  So that only the people I choose can run agents there

  Scenario: The admin signs in and out
    Given I am signed in to the automation service as its admin
    Then the automation service's session cookie should be safe for its scheme
    And the automation service should list the user "admin"
    When I sign out of the automation service
    Then I should be signed out of the automation service
    And the automation service should make no outside requests

  Scenario: A user made by the admin signs in, then is deactivated
    Given the automation service has a user "field-observer"
    And I am signed in to the automation service as "field-observer"
    Then the automation service should not list the agent "Webship Tide Gauge"
    When I sign out of the automation service
    And I am signed in to the automation service as its admin
    And I deactivate the user "field-observer" in the automation service
    Then the automation service should refuse to sign in "field-observer"
