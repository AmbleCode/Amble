require 'tmpdir'; require_relative 'exact-cache-gems'
TESTS=[]
def test(name)
  return if ENV['AMBLE_CACHE_CLI_ONLY']=='1' && !name.start_with?('real pinned CLI','fresh explicit child','removing norc')
  yield; TESTS<<{'name'=>name,'result'=>'PASS'}
rescue =>e
  TESTS<<{'name'=>name,'result'=>'FAIL','error'=>e.message}; warn "FAIL #{name}: #{e.message}"
end
def assert(v); raise 'assertion failed' unless v; end
def denial(code)
  begin; yield; rescue ArgumentError=>e; assert(e.message==code); return; end
  raise 'Expected denial '+code
end
Dir.mktmpdir('amble-exact-cache-tests-') do |root|
  cache=File.join(root,'cache'); metadata=File.join(root,'metadata'); rubyroot=File.join(root,'ruby')
  FileUtils.mkdir_p([cache,File.join(metadata,'registry'),File.join(rubyroot,'lib/ruby/gems/3.3.0/specifications/default'),File.join(root,'build/lib')])
  File.write(File.join(root,'build/lib/fastlane.rb'),'# Inert synthetic recipe test fixture, not publisher or release evidence.\n')
  spec=Gem::Specification.new{|s|s.name='fastlane';s.version='2.242.0';s.summary='Synthetic exact-cache test';s.authors=['Amble tests'];s.files=['lib/fastlane.rb'];s.license='MIT';s.add_runtime_dependency('json','>= 0')}
  Dir.chdir(File.join(root,'build')){Gem::Package.build(spec,true)}
  FileUtils.cp(File.join(root,'build/fastlane-2.242.0.gem'),cache)
  arc=File.join(cache,'fastlane-2.242.0.gem'); original_archive=File.binread(arc)
  default_spec=File.join(Gem.default_specifications_dir,'json-2.7.2.gemspec')
  d=ExactCacheGems.parse_spec(default_spec,'default')
  freshspec=File.join(rubyroot,'lib/ruby/gems/3.3.0/specifications/default/json-2.7.2.gemspec'); FileUtils.cp(default_spec,freshspec)
  pub={'name'=>'fastlane','version'=>'2.242.0','platform'=>'ruby','sha'=>Digest::SHA256.file(arc).hexdigest,'dependencies'=>{'runtime'=>[{'name'=>'json','requirements'=>'>= 0'}]}}
  pubpath=File.join(metadata,'registry/fastlane.json'); File.write(pubpath,JSON.generate(pub))
  r={'name'=>'fastlane','version'=>'2.242.0','platform'=>'ruby','origin'=>'installed','runtimeDependencies'=>[{'name'=>'json','requirements'=>['>= 0']}],'archive'=>{'relativePath'=>'fastlane-2.242.0.gem','bytes'=>File.size(arc),'sha256'=>pub['sha'],'registrySha256'=>pub['sha'],'registryMetadataFile'=>'registry/fastlane.json','registryMetadataSha256'=>Digest::SHA256.file(pubpath).hexdigest}}
  base={'schema'=>'amble-fastlane-cache-lock/v1','host'=>{'platform'=>'darwin','arch'=>'arm64'},'rubyVersion'=>RUBY_VERSION,'fastlaneVersion'=>'2.242.0','rows'=>[r,d],'installOrder'=>['fastlane']}
  lockfile=File.join(root,'lock.json')
  make=lambda do |lock=base,sha=nil|
    File.write(lockfile,JSON.generate(lock)); ExactCacheGems.verify(lock_path:lockfile,lock_sha256:sha||Digest::SHA256.file(lockfile).hexdigest,cache_root:cache,metadata_root:metadata,ruby_root:rubyroot,platform:'darwin',arch:'arm64')
  end
  changed=lambda{|&block|l=JSON.parse(JSON.generate(base));block.call(l);l}
  test('exact archive + default dependency verifies without install'){p=make.call;assert(p[:order]==['fastlane'])}
  test('pin mismatch denies before archive access'){denial('LOCK_HASH_MISMATCH'){make.call(base,'0'*64)}}
  test('missing archive'){File.rename(arc,arc+'.saved');begin;denial('MISSING_OR_LINKED_INPUT'){make.call};ensure;File.rename(arc+'.saved',arc);end}
  test('same-size archive corruption'){b=original_archive.dup;b.setbyte(b.size-1,b.getbyte(b.size-1)^1);File.binwrite(arc,b);begin;denial('ARCHIVE_HASH_MISMATCH'){make.call};ensure;File.binwrite(arc,original_archive);end}
  test('absolute cache path refused'){l=changed.call{|x|x['rows'][0]['archive']['relativePath']=arc};denial('BAD_ARCHIVE_PATH'){make.call(l)}}
  test('parent traversal refused'){l=changed.call{|x|x['rows'][0]['archive']['relativePath']='../fastlane-2.242.0.gem'};denial('BAD_ARCHIVE_PATH'){make.call(l)}}
  test('symlink archive refused'){File.rename(arc,arc+'.saved');File.symlink(arc+'.saved',arc);begin;denial('MISSING_OR_LINKED_INPUT'){make.call};ensure;File.unlink(arc);File.rename(arc+'.saved',arc);end}
  test('metadata digest mismatch'){l=changed.call{|x|x['rows'][0]['archive']['registryMetadataSha256']='0'*64};denial('METADATA_HASH_MISMATCH'){make.call(l)}}
  test('wrong registry identity rejected'){orig=File.read(pubpath);p=pub.merge('name'=>'other');File.write(pubpath,JSON.generate(p));l=changed.call{|x|x['rows'][0]['archive']['registryMetadataSha256']=Digest::SHA256.file(pubpath).hexdigest};begin;denial('REGISTRY_IDENTITY_DRIFT'){make.call(l)};ensure;File.write(pubpath,orig);end}
  test('registry dependency drift rejected'){orig=File.read(pubpath);p=pub.merge('dependencies'=>{'runtime'=>[]});File.write(pubpath,JSON.generate(p));l=changed.call{|x|x['rows'][0]['archive']['registryMetadataSha256']=Digest::SHA256.file(pubpath).hexdigest};begin;denial('REGISTRY_DEPENDENCY_DRIFT'){make.call(l)};ensure;File.write(pubpath,orig);end}
  test('missing transitive cannot trigger resolution'){l=changed.call{|x|x['rows']=x['rows'][0,1]};denial('MISSING_TRANSITIVE'){make.call(l)}}
  test('unsatisfied transitive refused'){l=changed.call{|x|x['rows'][0]['runtimeDependencies'][0]['requirements']=['>= 99']};denial('UNSATISFIED_TRANSITIVE'){make.call(l)}}
  test('new Ruby default version refused'){l=changed.call{|x|x['rows'][1]['version']='9.0.0'};denial('RUBY_GEM_INVENTORY_DRIFT'){make.call(l)}}
  test('Ruby version refused'){l=changed.call{|x|x['rubyVersion']='3.3.11'};denial('RUBY_VERSION_DRIFT'){make.call(l)}}
  test('host drift refused'){l=changed.call{|x|x['host']['arch']='x64'};denial('HOST_DRIFT'){make.call(l)}}
  test('order drift refused'){l=changed.call{|x|x['installOrder']=[]};denial('INSTALL_ORDER_DRIFT'){make.call(l)}}
  test('exact local command and isolated environment'){p=make.call;calls=[];ExactCacheGems.install(p,gem_home:File.join(root,'new-gems'),bin_dir:File.join(root,'new-bin'),child_home:File.join(root,'new-home'),runner:lambda{|ruby,args,env|calls<<[ruby,args,env]});assert(calls.size==1);assert(calls[0][1].include?(arc));assert(%w[--local --ignore-dependencies --norc --no-document --env-shebang].all?{|x|calls[0][1].include?(x)});assert(!calls[0][2].key?('RUBYOPT')&&!calls[0][2].key?('RUBYLIB'));assert(calls[0][2]['GEM_HOME']==File.join(root,'new-gems'))}
  test('existing target denied without command'){p=make.call;denial('INSTALL_TARGET_NOT_FRESH'){ExactCacheGems.install(p,gem_home:cache,bin_dir:File.join(root,'new-bin'),child_home:File.join(root,'new-home'),runner:lambda{|*_|raise 'must not run'})}}
  test('postinstall extra Gem denied'){p=make.call;home=File.join(root,'post');FileUtils.mkdir_p(File.join(home,'specifications'));File.write(File.join(home,'specifications/fastlane-2.242.0.gemspec'),spec.to_ruby);assert(ExactCacheGems.verify_installed(p,gem_home:home));FileUtils.cp(freshspec,File.join(home,'specifications/json-2.7.2.gemspec'));denial('INSTALLED_INVENTORY_DRIFT'){ExactCacheGems.verify_installed(p,gem_home:home)}}
end
# Real pinned CLI regressions, using only a synthetic local Gem and owned settings.
require 'open3'
Dir.mktmpdir('amble-cache-cli-') do |root|
  fresh=File.join(root,'fresh'); ambient=File.join(root,'ambient'); FileUtils.mkdir_p(ambient)
  poison=File.join(root,'ambient.rb'); marker=File.join(root,'ambient-loaded')
  File.write(poison,"File.write(#{marker.inspect}, 'ambient Ruby startup executed')\n")
  settings=File.join(root,'poison.gemrc')
  File.write(settings,"---\ninstall: --no-wrappers\n:gemhome: #{File.join(root,'wrong-home')}\n")
  trace=File.join(root,'config.json')
  probe=File.join(root,'owned-settings-probe.rb')
  File.write(probe, <<~RUBY)
    require 'json'
    require 'rubygems/config_file'
    Gem::ConfigFile.send(:remove_const, :SYSTEM_WIDE_CONFIG_FILE)
    Gem::ConfigFile.const_set(:SYSTEM_WIDE_CONFIG_FILE, #{settings.inspect})
    module AmbleOwnedConfigProbe
      def initialize(args)
        super
        File.write(#{trace.inspect}, JSON.generate({
          'norc'=>args.include?('--norc'), 'install'=>self['install'],
          'configuredGemHome'=>self[:gemhome], 'env'=>ENV.to_h
        }))
      end
    end
    Gem::ConfigFile.prepend(AmbleOwnedConfigProbe)
  RUBY
  build=File.join(root,'build'); FileUtils.mkdir_p(File.join(build,'lib'))
  File.write(File.join(build,'lib/amble_cli_fixture.rb'),"# Synthetic inert CLI fixture.\n")
  spec=Gem::Specification.new do |s|
    s.name='amble-cli-fixture';s.version='1.0.0';s.summary='Synthetic isolation regression'
    s.authors=['Amble tests'];s.files=['lib/amble_cli_fixture.rb'];s.license='MIT'
  end
  Dir.chdir(build){Gem::Package.build(spec,true)}
  archive=File.join(build,'amble-cli-fixture-1.0.0.gem')
  plan={ruby:RbConfig.ruby,order:['amble-cli-fixture'],archives:{'amble-cli-fixture'=>archive}}
  invocation=nil
  ExactCacheGems.install(plan,gem_home:File.join(fresh,'gems'),bin_dir:File.join(fresh,'bin'),child_home:File.join(fresh,'home'),runner:lambda{|ruby,args,env|invocation=[ruby,args,env]})
  ruby,args,env=invocation
  # Poison parent settings after this test interpreter has already started.
  saved=ENV.to_h
  ENV.update({'HOME'=>ambient,'GEM_HOME'=>ambient,'GEM_PATH'=>ambient,'GEMRC'=>settings,'RUBYOPT'=>'-r'+poison,'RUBYLIB'=>ambient,'BUNDLE_GEMFILE'=>File.join(ambient,'Gemfile'),'FASTLANE_USER_DIR'=>ambient})
  begin
    FileUtils.mkdir_p(env.fetch('TMPDIR'))
    output,status=Open3.capture2e(env,ruby,'-r',probe,*args,unsetenv_others:true)
    config=File.exist?(trace) ? JSON.parse(File.read(trace)) : {}
    test('real pinned CLI accepts helper argv and installs only synthetic exact local Gem') do
      warn output unless status.success?
      assert(status.success?)
      assert(File.file?(File.join(env.fetch('GEM_HOME'),'specifications/amble-cli-fixture-1.0.0.gemspec')))
      assert(Dir.children(File.join(env.fetch('GEM_HOME'),'specifications'))==['amble-cli-fixture-1.0.0.gemspec'])
    end
    test('fresh explicit child env plus retained norc rejects ambient and system settings') do
      assert(config['norc']==true && config['install'].nil? && config['configuredGemHome'].nil?)
      child=config.fetch('env');assert(child['HOME']==env.fetch('HOME') && child['GEMRC']=='/dev/null')
      assert(child['GEM_HOME']==env.fetch('GEM_HOME') && child['GEM_PATH']==env.fetch('GEM_PATH'))
      %w[RUBYOPT RUBYLIB BUNDLE_GEMFILE FASTLANE_USER_DIR].each{|k|assert(!child.key?(k))}
      assert(!File.exist?(marker) && !File.exist?(File.join(root,'wrong-home')))
    end
    test('removing norc admits owned poisoned system config; retaining it prevents merge') do
      # Help observes real configuration without another install. RubyGems ignores
      # unknown extra options; use a supported poison and verify actual merging.
      stripped=args.reject{|a|a=='--norc'}+['--help']
      rejected,bad_status=Open3.capture2e(env,ruby,'-r',probe,*stripped,unsetenv_others:true)
      observed=JSON.parse(File.read(trace))
      assert(bad_status.success? && observed['norc']==false)
      assert(observed['install']=='--no-wrappers' && observed['configuredGemHome']==File.join(root,'wrong-home'))
    end
  ensure
    ENV.replace(saved)
  end
end

puts JSON.pretty_generate({'scope'=>'Synthetic recipe denials and actual pinned CLI synthetic Gem only; no Fastlane/native/compiler/network/signing','tests'=>TESTS,'pass'=>TESTS.count{|r|r['result']=='PASS'},'fail'=>TESTS.count{|r|r['result']=='FAIL'}})
exit(TESTS.any?{|r|r['result']=='FAIL'} ? 1 : 0)
