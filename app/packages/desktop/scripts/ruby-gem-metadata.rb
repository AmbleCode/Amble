require 'ripper'
require 'json'

def constant(node)
  return nil unless node.is_a?(Array)
  if node[0] == :var_ref && node[1][0] == :@const
    node[1][1]
  elsif node[0] == :const_path_ref
    prefix = constant(node[1])
    prefix && "#{prefix}::#{node[2][1]}"
  end
end

def literal(node)
  return { 'unknown' => true } unless node.is_a?(Array)
  if node[0] == :string_literal
    content = node[1]
    return '' if content == [:string_content]
    return content[1][1] if content.length == 2 && content[1][0] == :@tstring_content
  elsif node[0] == :array
    return (node[1] || []).map { |child| literal(child) }
  elsif node[0] == :call && node[2][1] == '.' && node[3][1] == 'freeze'
    return literal(node[1])
  elsif constant(node) == 'Gem::Platform::RUBY'
    return { 'rubyPlatformConstant' => true }
  end
  { 'unknown' => true }
end

def metadata(source)
  fields = { 'name' => [], 'version' => [], 'licenses' => [], 'platform' => [], 'license' => [] }
  ast = Ripper.sexp(source)
  return { 'invalid' => true } unless ast
  unconditional_nodes = [:program, :bodystmt, :assign, :field, :var_ref, :vcall,
                         :do_block, :brace_block, :paren]
  walk = lambda do |node, parent = nil, index = nil, conditional = false|
    return unless node.is_a?(Array)
    if node[0].is_a?(Symbol)
      call = node[0] == :method_add_block ? node[1] : nil
      constructor = call && call[0] == :call && constant(call[1]) == 'Gem::Specification' &&
                    call[2][1] == '.' && call[3][1] == 'new'
      conditional ||= !unconditional_nodes.include?(node[0]) && !constructor
    end
    if node[0] == :field && fields.key?(node[3][1])
      receiver = node[1]
      expected_receiver = [:var_ref, :vcall].include?(receiver[0]) && receiver[1][0] == :@ident && receiver[1][1] == 's'
      value = expected_receiver && !conditional && parent && parent[0] == :assign && index == 1 ? literal(parent[2]) : { 'unknown' => true }
      fields[node[3][1]] << value
    end
    node.each_with_index do |child, child_index|
      next unless child.is_a?(Array)
      guarded = conditional || (node[0] == :bodystmt && child_index != 1)
      walk.call(child, node, child_index, guarded)
    end
  end
  walk.call(ast)
  fields
end

puts JSON.generate(JSON.parse(STDIN.read).map { |source| metadata(source) })
