# Inert local recipe proposal. No install runs unless mode=install is explicitly selected.
require 'json'
require 'digest'
require 'pathname'
require 'rbconfig'
require 'fileutils'
require 'rubygems'
require 'rubygems/package'
module ExactCacheGems
  module_function
  def deny(code); raise ArgumentError, code; end
  def require_true(value, code); deny(code) unless value; end
  def ordinary_file(root, relative)
    require_true(relative.is_a?(String) && !relative.empty?, 'BAD_ARCHIVE_PATH')
    parts=relative.split('/'); require_true(parts.none?{|s|s.empty? || s=='.' || s=='..'} && !Pathname.new(relative).absolute?, 'BAD_ARCHIVE_PATH')
    base=File.expand_path(root); require_true(File.directory?(base) && !File.symlink?(base), 'BAD_ROOT')
    current=base
    parts.each{|s|current=File.join(current,s); require_true(File.exist?(current) && !File.symlink?(current),'MISSING_OR_LINKED_INPUT')}
    require_true(File.file?(current) && File.realpath(current).start_with?(File.realpath(base)+'/'),'NONREGULAR_INPUT')
    current
  end
  def dep_key(deps)
    deps.map{|d|[d.fetch('name'),Gem::Requirement.new(d.fetch('requirements')).requirements.map{|op,v|[op,v.to_s]}.sort]}.sort
  end
  def parse_spec(path, origin)
    require_true(File.file?(path) && !File.symlink?(path), 'SPEC_LINK_OR_MISSING')
    s=File.read(path); stub=s.match(/^# stub: (\S+) (\S+) (\S+)/)
    n=s.match(/^  s.name = "([^"]+)"\.freeze$/); v=s.match(/^  s.version = "([^"]+)"\.freeze$/)
    require_true(stub && n && v && [n[1],v[1]]==[stub[1],stub[2]] && !s.match(/^  s.platform =/),'SPEC_SHAPE_CHANGED')
    deps=[]
    s.lines.each do |line|
      next unless line.include?('s.add_') && line.include?('dependency')
      m=line.chomp.match(/^  s.add_(runtime|development)_dependency\(%q<([^>]+)>\.freeze, \[(.*)\]\)$/)
      require_true(m,'SPEC_DEPENDENCY_SHAPE'); vals=m[3].scan(/"([^"\\]+)"\.freeze/).flatten
      require_true(vals.map{|q|'"'+q+'".freeze'}.join(', ')==m[3],'SPEC_DEPENDENCY_SHAPE')
      deps<<{'name'=>m[2],'requirements'=>vals} if m[1]=='runtime'
    end
    {'name'=>n[1],'version'=>v[1],'platform'=>stub[3],'origin'=>origin,'runtimeDependencies'=>deps}
  end
  def spec_rows(root, origin)
    require_true(File.directory?(root) && !File.symlink?(root),'SPEC_ROOT_MISSING')
    Dir.children(root).sort.filter_map{|n|parse_spec(File.join(root,n),origin) if n.end_with?('.gemspec')}
  end
  def identity(row); row.values_at('name','version','platform','origin'); end
  def closure(rows)
    require_true(rows.map{|r|identity(r)}.uniq.size==rows.size,'DUPLICATE_IDENTITY')
    ranks={'default'=>0,'bundled'=>1,'installed'=>2}
    selected=rows.group_by{|r|r.fetch('name')}.transform_values{|rs|rs.max_by{|r|[Gem::Version.new(r.fetch('version')),ranks.fetch(r.fetch('origin'))]}}
    states={}; order=[]
    visit=lambda do |name|
      deny('MISSING_TRANSITIVE') unless selected[name]
      deny('DEPENDENCY_CYCLE') if states[name]==:active
      next if states[name]==:done
      states[name]=:active
      selected[name].fetch('runtimeDependencies').each do |d|
        target=selected[d.fetch('name')]; require_true(target,'MISSING_TRANSITIVE')
        require_true(Gem::Requirement.new(d.fetch('requirements')).satisfied_by?(Gem::Version.new(target.fetch('version'))),'UNSATISFIED_TRANSITIVE')
        visit.call(d.fetch('name'))
      end
      states[name]=:done; order<<name
    end
    selected.keys.sort.each{|n|visit.call(n)}
    [selected,order]
  end
  def verify(lock_path:, lock_sha256:, cache_root:, metadata_root:, ruby_root:, platform:, arch:)
    require_true(File.file?(lock_path) && !File.symlink?(lock_path),'LOCK_MISSING_OR_LINKED')
    require_true(Digest::SHA256.file(lock_path).hexdigest==lock_sha256,'LOCK_HASH_MISMATCH')
    lock=JSON.parse(File.read(lock_path)); require_true(lock['schema']=='amble-fastlane-cache-lock/v1','LOCK_SCHEMA')
    require_true(lock['host']=={'platform'=>platform,'arch'=>arch},'HOST_DRIFT')
    require_true(lock['rubyVersion']==RUBY_VERSION,'RUBY_VERSION_DRIFT')
    rows=lock.fetch('rows'); require_true(rows.is_a?(Array) && !rows.empty?,'EMPTY_LOCK')
    selected,order=closure(rows); fastlane=selected['fastlane']; require_true(fastlane && fastlane['version']==lock['fastlaneVersion'] && fastlane['origin']=='installed','FASTLANE_DRIFT')
    expected_order=order.select{|n|selected[n]['origin']=='installed'}
    require_true(lock['installOrder']==expected_order,'INSTALL_ORDER_DRIFT')
    ruby_gems=File.join(ruby_root,'lib/ruby/gems/3.3.0/specifications')
    actual=spec_rows(ruby_gems,'bundled')+spec_rows(File.join(ruby_gems,'default'),'default')
    expected=rows.reject{|r|r['origin']=='installed'}
    require_true(actual.map{|r|identity(r)}.sort==expected.map{|r|identity(r)}.sort,'RUBY_GEM_INVENTORY_DRIFT')
    by_id=actual.to_h{|r|[identity(r),r]}
    expected.each{|r|require_true(dep_key(by_id.fetch(identity(r))['runtimeDependencies'])==dep_key(r.fetch('runtimeDependencies')),'RUBY_GEM_DEPENDENCY_DRIFT')}
    archives={}
    rows.each do |r|
      next if r['origin']=='default'
      a=r.fetch('archive'); file=ordinary_file(cache_root,a.fetch('relativePath'))
      require_true(File.size(file)==a['bytes'],'ARCHIVE_SIZE_MISMATCH')
      digest=Digest::SHA256.file(file).hexdigest
      require_true(digest==a['sha256'] && digest==a['registrySha256'],'ARCHIVE_HASH_MISMATCH')
      metadata=ordinary_file(metadata_root,a.fetch('registryMetadataFile'))
      require_true(Digest::SHA256.file(metadata).hexdigest==a['registryMetadataSha256'],'METADATA_HASH_MISMATCH')
      published=JSON.parse(File.read(metadata))
      require_true(published.values_at('name','version','platform')==r.values_at('name','version','platform') && published['sha']==digest,'REGISTRY_IDENTITY_DRIFT')
      require_true(dep_key(published.fetch('dependencies').fetch('runtime').map{|d|{'name'=>d['name'],'requirements'=>d['requirements'].split(',').map(&:strip)}})==dep_key(r.fetch('runtimeDependencies')),'REGISTRY_DEPENDENCY_DRIFT')
      pkg=Gem::Package.new(file); pkg.verify; spec=pkg.spec
      require_true([spec.name,spec.version.to_s,spec.platform.to_s]==r.values_at('name','version','platform'),'ARCHIVE_IDENTITY_DRIFT')
      require_true(spec.required_ruby_version.satisfied_by?(Gem::Version.new(RUBY_VERSION)),'REQUIRED_RUBY_DRIFT')
      require_true(spec.required_rubygems_version.satisfied_by?(Gem::Version.new(Gem::VERSION)),'REQUIRED_RUBYGEMS_DRIFT')
      deps=spec.runtime_dependencies.map{|d|{'name'=>d.name,'requirements'=>d.requirement.as_list}}
      require_true(dep_key(deps)==dep_key(r.fetch('runtimeDependencies')),'ARCHIVE_DEPENDENCY_DRIFT')
      archives[r['name']]=file if r['origin']=='installed'
    end
    {lock:lock, selected:selected, order:expected_order, archives:archives, ruby:File.join(ruby_root,'bin/ruby'), ruby_root:ruby_root}
  end
  def install(plan, gem_home:, bin_dir:, child_home:, runner:)
    [gem_home,bin_dir,child_home].each{|p|require_true(Pathname.new(p).absolute? && !File.exist?(p),'INSTALL_TARGET_NOT_FRESH')}
    ruby=plan.fetch(:ruby); ruby_bin=File.dirname(ruby)
    # Fresh process environment: no inherited RUBYOPT/RUBYLIB/Gem plugins/settings.
    env={'HOME'=>child_home,'TMPDIR'=>File.join(child_home,'tmp'),'PATH'=>[ruby_bin,'/usr/bin','/bin','/usr/sbin','/sbin'].join(':'),'GEM_HOME'=>gem_home,'GEM_PATH'=>gem_home,'GEMRC'=>'/dev/null','LANG'=>'en_US.UTF-8'}
    plan.fetch(:order).each do |name|
      argv=['-S','gem','install',plan.fetch(:archives).fetch(name),'--norc','--local','--ignore-dependencies','--no-document','--env-shebang','--bindir',bin_dir]
      runner.call(ruby,argv,env)
    end
  end
  def verify_installed(plan, gem_home:)
    actual=spec_rows(File.join(gem_home,'specifications'),'installed'); expected=plan.fetch(:lock).fetch('rows').select{|r|r['origin']=='installed'}
    require_true(actual.map{|r|identity(r)}.sort==expected.map{|r|identity(r)}.sort,'INSTALLED_INVENTORY_DRIFT')
    by_id=actual.to_h{|r|[identity(r),r]}; expected.each{|r|require_true(dep_key(by_id.fetch(identity(r))['runtimeDependencies'])==dep_key(r.fetch('runtimeDependencies')),'INSTALLED_DEPENDENCY_DRIFT')}
    true
  end
end
if $PROGRAM_NAME==__FILE__
  install_mode=ARGV.first=='--install'; ARGV.shift if install_mode
  abort 'usage: exact-cache-gems.rb [--install] LOCK LOCK_SHA CACHE_ROOT METADATA_ROOT RUBY_ROOT [GEM_HOME BIN_DIR CHILD_HOME]' unless ARGV.size==(install_mode ? 8 : 5)
  plan=ExactCacheGems.verify(lock_path:ARGV[0],lock_sha256:ARGV[1],cache_root:ARGV[2],metadata_root:ARGV[3],ruby_root:ARGV[4],platform:RUBY_PLATFORM.include?('darwin') ? 'darwin' : RUBY_PLATFORM,arch:RbConfig::CONFIG['host_cpu'].sub(/^aarch64$/,'arm64'))
  if install_mode
    gem_home,bin_dir,child_home=ARGV[5..7]
    runner=lambda do |ruby,argv,env|
      FileUtils.mkdir_p(env.fetch('TMPDIR'))
      ok=system(env,ruby,*argv,unsetenv_others:true)
      abort 'EXACT_LOCAL_GEM_INSTALL_FAILED' unless ok
    end
    ExactCacheGems.install(plan,gem_home:gem_home,bin_dir:bin_dir,child_home:child_home,runner:runner)
    ExactCacheGems.verify_installed(plan,gem_home:gem_home)
  end
  puts JSON.pretty_generate({'result'=>install_mode ? 'EXACT_INSTALLED_INVENTORY_VERIFIED' : 'VERIFIED_PLAN_ONLY','installedArchiveCount'=>plan[:order].size,'order'=>plan[:order],'networkInstall'=>false,'installerFlags'=>['--local','--ignore-dependencies','--no-document','--env-shebang','--norc'],'nativeInstallExecuted'=>install_mode})
end
