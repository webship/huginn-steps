# The demo of huginn-steps, made in the running app (bin/rails runner): the admin, its password read from the input
# (never from a command line or a file the app keeps), and a scenario of made-up agents that use no network: a tide
# gauge whose events are sent by hand, a formatter, and an alert on spring tides. Run again, it changes nothing.
password = STDIN.read.strip
abort 'No password on the input.' if password.length < 12

admin = User.find_or_initialize_by(username: 'admin')
admin.email = 'admin@example.com'
admin.password = password
admin.password_confirmation = password
admin.invitation_code = User::INVITATION_CODES.first
admin.admin = true
admin.save!

def agent(user, type, name, options, sources = [])
  a = type.constantize.find_or_initialize_by(user: user, name: name)
  a.options = options
  a.keep_events_for = 0
  a.schedule = a.default_schedule
  a.sources = sources
  a.save!
  a
end

gauge = agent(admin, 'Agents::ManualEventAgent', 'Webship Tide Gauge', {})
formatter = agent(admin, 'Agents::EventFormattingAgent', 'Webship Tide Formatter',
  { 'instructions' => { 'message' => 'Tide {{tide}} at {{height}}', 'tide' => '{{tide}}' }, 'mode' => 'clean' }, [gauge])
alert = agent(admin, 'Agents::TriggerAgent', 'Webship High Tide Alert',
  { 'expected_receive_period_in_days' => '30', 'keep_event' => 'false', 'message' => 'A spring tide: {{message}}',
    'rules' => [{ 'type' => 'regex', 'value' => 'spring', 'path' => '$.tide' }] }, [formatter])

scenario = admin.scenarios.find_or_initialize_by(name: 'Webship Field Station')
scenario.description = 'Made-up agents of a made-up field station: a tide gauge, a formatter and an alert.'
scenario.agents = [gauge, formatter, alert]
scenario.save!

# One reading of the gauge, passed along the scenario once, so the formatter and the alert have received an event (a
# dry run takes one) and made their own.
if gauge.events.empty?
  gauge.create_event(payload: { 'tide' => 'spring', 'height' => '2.4 m' })
  Agent.receive!
  Agent.receive!
end

puts "The demo: #{User.count} user(s), #{Agent.count} agent(s), #{Scenario.count} scenario(s)."
