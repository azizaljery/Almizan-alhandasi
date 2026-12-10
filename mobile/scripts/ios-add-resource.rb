# يضيف ملفًا إلى موارد هدف App في مشروع Xcode (مثل PrivacyInfo.xcprivacy) حتى يُضمَّن في حزمة التطبيق.
# الاستعمال (من mobile/): ruby scripts/ios-add-resource.rb ios/App/App.xcodeproj App/PrivacyInfo.xcprivacy
require 'xcodeproj'
project_path, rel = ARGV
project = Xcodeproj::Project.open(project_path)
target = project.targets.find { |t| t.name == 'App' } or abort('لا هدف باسم App')
group = project.main_group.find_subpath('App', true)
name = File.basename(rel)
ref = group.files.find { |f| f.path == name } || group.new_reference(name)
unless target.resources_build_phase.files_references.include?(ref)
  target.resources_build_phase.add_file_reference(ref, true)
end
project.save
puts "added #{rel} to #{target.name} resources"
